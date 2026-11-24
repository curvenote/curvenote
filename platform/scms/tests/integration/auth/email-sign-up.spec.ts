/* eslint-disable import/no-extraneous-dependencies */
import { describe, test, expect, vi } from 'vitest';
import { Authenticator } from 'remix-auth';
import { uuidv7 } from 'uuidv7';
import {
  confirmEmailVerificationCode,
  dbCreateUserWithPrimaryLinkedAccount,
  getPrismaClient,
  hasVerifiedEmail,
  registerEmailStrategy,
  requestEmailSignIn,
  sendEmailVerificationCode,
  validateAllSignupSteps,
} from '@curvenote/scms-server';
import type { AuthenticatedUserWithProviderCookie } from '@curvenote/scms-server';
import { requestWith, sessionCookie } from './session';

/**
 * Signing up by email against the test database: an address no account holds asks for a code on
 * /login, and the code makes a new account, when `auth.email.provisionNewUser` is on. The code
 * never makes a second account for an address someone already holds, and the refusals
 * (`decideSignIn`) stop it without making one. Then the sign-up checklist's verify-email step.
 */

type EmailOptions = { provisionNewUser?: boolean; blockedDomains?: string[] };

function configWith(email: EmailOptions = {}) {
  return {
    api: { authCookieSecret: 'email-sign-up-integration-test-secret' },
    auth: { email: { allowLogin: true, provisionNewUser: true, ...email } },
    app: { emailVerification: { enabled: true } },
  } as any;
}

const signUpConfig = configWith();

function newAddress(domain = 'example.com') {
  return `email-sign-up-${uuidv7()}@${domain}`;
}

/** Just enough of a request context to send a code; emails are captured, not sent. */
/** A session cookie that signed in as these tests started. */
const freshSession = await sessionCookie();

function context(config = signUpConfig, user?: unknown) {
  const sendEmail = vi.fn();
  const ctx = {
    $config: config,
    asBaseUrl: (path: string) => `http://localhost${path}`,
    // The throttles read the client's IP from the request; there's none here, as in local dev.
    // A session that signed in just now: confirming a first address needs a recent sign-in.
    request: requestWith(freshSession),
    sendEmail,
    user,
  } as any;
  /** The code in the one email sent, once it has been. */
  const code = async () => {
    await vi.waitFor(() => expect(sendEmail).toHaveBeenCalledTimes(1));
    return sendEmail.mock.calls[0][0].templateProps.code as string;
  };
  return { ctx, sendEmail, code };
}

/** Asks for a sign-in code on /login, as the page does, and returns it. */
async function askForCode(email: string, config = signUpConfig) {
  const { ctx, code } = context(config);
  requestEmailSignIn(ctx, email);
  return code();
}

/** Enters the code, as the code dialog on /login posts it to /auth/email. */
function enterCode(email: string, code: string, config = signUpConfig) {
  const auth = new Authenticator<AuthenticatedUserWithProviderCookie>();
  registerEmailStrategy(config, auth);
  const request = new Request('http://localhost/auth/email', {
    method: 'POST',
    body: new URLSearchParams({ intent: 'code', email, code }),
  });
  return auth.authenticate('email', request);
}

/** The users who hold this address, in any way: typed at signup, or by a linked account. */
async function usersWith(email: string) {
  const prisma = await getPrismaClient();
  return prisma.user.findMany({
    where: {
      OR: [
        { email: { equals: email, mode: 'insensitive' } },
        { linkedAccounts: { some: { email: { equals: email, mode: 'insensitive' } } } },
        { linkedAccounts: { some: { idAtProvider: email } } },
      ],
    },
    include: { linkedAccounts: true },
  });
}

async function userWithLinkedAccounts(id: string) {
  const prisma = await getPrismaClient();
  return prisma.user.findUniqueOrThrow({ where: { id }, include: { linkedAccounts: true } });
}

/** A user who signed up with Google, so has no `email` linked account. */
async function googleUser(email = newAddress()) {
  const { id } = await dbCreateUserWithPrimaryLinkedAccount({
    email,
    primaryProvider: 'google',
    profile: { id: `google-${uuidv7()}`, email },
  });
  return { email, id };
}

describe('Signing in by email with an address Google verified', () => {
  test('signs in to that account and adds the address, confirmed and primary', async () => {
    const { email, id } = await googleUser();

    const signedIn = await enterCode(email, await askForCode(email));
    expect(signedIn.userId).toBe(id);

    const [user, ...others] = await usersWith(email);
    expect(others).toHaveLength(0);
    const address = user.linkedAccounts.find((a) => a.provider === 'email');
    expect(address).toMatchObject({ idAtProvider: email, pending: false });
    expect(user.primary_email).toBe(address?.id);
  });
});

describe('Signing up by email', () => {
  test('a code sent to a new address makes a new account, signed in by email', async () => {
    const email = newAddress();
    const code = await askForCode(email);
    expect(code).toMatch(/^\d{6}$/);

    const signedIn = await enterCode(email, code);
    expect(signedIn).toMatchObject({ provider: 'email', primaryProvider: 'email', pending: true });

    const [user, ...others] = await usersWith(email);
    expect(others).toHaveLength(0);
    expect(user.id).toBe(signedIn.userId);
    // A new account goes through the sign-up checklist.
    expect(user).toMatchObject({ email, pending: true, primaryProvider: 'email' });
    // The code proved the address: its email linked account is confirmed, and the primary email.
    const [account] = user.linkedAccounts;
    expect(user.linkedAccounts).toHaveLength(1);
    expect(account).toMatchObject({ provider: 'email', idAtProvider: email, pending: false });
    expect(user.primary_email).toBe(account.id);
    expect(hasVerifiedEmail(user as any)).toBe(true);
  });

  test('an address in capitals signs up as its lower-case form', async () => {
    const email = newAddress();
    const code = await askForCode(email.toUpperCase());
    const signedIn = await enterCode(email.toUpperCase(), code);
    const user = await userWithLinkedAccounts(signedIn.userId);
    expect(user.email).toBe(email);
    expect(user.linkedAccounts[0]).toMatchObject({ provider: 'email', idAtProvider: email });
  });

  test('the next code signs in to the account made, not another', async () => {
    const email = newAddress();
    const first = await enterCode(email, await askForCode(email));
    // One email a minute per address: as if a minute has passed.
    const prisma = await getPrismaClient();
    await prisma.emailSignIn.update({ where: { email }, data: { last_sent_at: null } });

    const again = await enterCode(email, await askForCode(email));
    expect(again.userId).toBe(first.userId);
    expect(await usersWith(email)).toHaveLength(1);
  });

  test('the code is used up by signing up', async () => {
    const email = newAddress();
    const code = await askForCode(email);
    await enterCode(email, code);
    await expect(enterCode(email, code)).rejects.toMatchObject({ name: 'EmailSignInError' });
    expect(await usersWith(email)).toHaveLength(1);
  });
});

describe('Signing up by email is refused', () => {
  test('with new accounts off, a new address is sent no code', async () => {
    const email = newAddress();
    const { ctx, sendEmail } = context(configWith({ provisionNewUser: false }));
    requestEmailSignIn(ctx, email);
    // The page answers before the address is looked up; give the lookup time to finish.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(sendEmail).not.toHaveBeenCalled();
    const prisma = await getPrismaClient();
    expect(await prisma.emailSignIn.findUnique({ where: { email } })).toBeNull();
  });

  test('with new accounts turned off after the code was sent, the code makes no account', async () => {
    const email = newAddress();
    const code = await askForCode(email);
    await expect(
      enterCode(email, code, configWith({ provisionNewUser: false })),
    ).rejects.toMatchObject({
      name: 'EmailSignInError',
      message: 'There’s no account for this address.',
    });
    expect(await usersWith(email)).toHaveLength(0);
  });

  test('an address at a blocked domain makes no account', async () => {
    const config = configWith({ blockedDomains: ['blocked.example.org'] });
    const email = newAddress('blocked.example.org');
    const code = await askForCode(email, config);
    await expect(enterCode(email, code, config)).rejects.toMatchObject({
      name: 'EmailSignInError',
      message: expect.stringMatching(/^Addresses at this domain can't sign in/),
    });
    expect(await usersWith(email)).toHaveLength(0);
  });

  test('an address confirmed on another account signs in to that account, not a new one', async () => {
    const { email, id } = await googleUser();
    const verify = context(signUpConfig, await userWithLinkedAccounts(id));
    await sendEmailVerificationCode(verify.ctx, email);
    const confirm = context(signUpConfig, await userWithLinkedAccounts(id));
    expect(
      await confirmEmailVerificationCode(confirm.ctx, email, await verify.code()),
    ).toMatchObject({
      ok: true,
      email,
    });
    const prisma = await getPrismaClient();
    await prisma.emailSignIn.update({ where: { email }, data: { last_sent_at: null } });

    const signedIn = await enterCode(email, await askForCode(email));
    expect(signedIn.userId).toBe(id);
    expect((await usersWith(email)).map((u) => u.id)).toEqual([id]);
  });

  test('an address only typed in at signup by another account makes no account', async () => {
    const email = newAddress();
    // An account whose address nobody has proved: it was only typed in.
    await dbCreateUserWithPrimaryLinkedAccount({
      email,
      primaryProvider: 'firebase',
      profile: { id: `firebase-${uuidv7()}` },
    });
    const code = await askForCode(email);
    await expect(enterCode(email, code)).rejects.toMatchObject({
      name: 'EmailSignInError',
      message: expect.stringMatching(/^Email sign-in isn’t on for this account yet/),
    });
    expect(await usersWith(email)).toHaveLength(1);
  });

  test('an address another account is still confirming signs up, and that account then cannot confirm it', async () => {
    const { id } = await googleUser();
    // The Google account asks to confirm a second address, and leaves it pending.
    const other = newAddress();
    const pending = context(signUpConfig, await userWithLinkedAccounts(id));
    await sendEmailVerificationCode(pending.ctx, other);
    const pendingCode = await pending.code();
    const prisma = await getPrismaClient();
    await prisma.emailSignIn.update({ where: { email: other }, data: { last_sent_at: null } });

    const signedIn = await enterCode(other, await askForCode(other));
    expect(signedIn.userId).not.toBe(id);

    const late = context(signUpConfig, await userWithLinkedAccounts(id));
    expect(await confirmEmailVerificationCode(late.ctx, other, pendingCode)).toEqual({
      ok: false,
      message: 'This address is confirmed on another account.',
    });
  });
});

describe('The sign-up checklist’s verify-email step', () => {
  const steps = [{ type: 'verify-email', title: 'Confirm your email' }] as any;
  const done = { steps: { 'verify-email': { completedAt: new Date().toISOString() } } };

  test('an account made by email sign-up has its address confirmed already', async () => {
    const email = newAddress();
    const { userId } = await enterCode(email, await askForCode(email));
    const user = await userWithLinkedAccounts(userId);
    expect(await validateAllSignupSteps(user as any, done, steps)).toEqual({
      isValid: true,
      errors: [],
    });
  });

  test('signup cannot finish until a code has confirmed the address', async () => {
    const { email, id } = await googleUser();
    // Marked done without a confirmed address, as a forged form post would leave it.
    const before = await validateAllSignupSteps(
      (await userWithLinkedAccounts(id)) as any,
      done,
      steps,
    );
    expect(before.isValid).toBe(false);
    expect(before.errors.join()).toMatch(/Email address not confirmed/);

    // Asked for, but the code not entered yet: still not confirmed.
    const verify = context(signUpConfig, await userWithLinkedAccounts(id));
    await sendEmailVerificationCode(verify.ctx, email);
    expect(
      (await validateAllSignupSteps((await userWithLinkedAccounts(id)) as any, done, steps))
        .isValid,
    ).toBe(false);

    const confirm = context(signUpConfig, await userWithLinkedAccounts(id));
    await confirmEmailVerificationCode(confirm.ctx, email, await verify.code());
    expect(
      await validateAllSignupSteps((await userWithLinkedAccounts(id)) as any, done, steps),
    ).toEqual({ isValid: true, errors: [] });
  });
});
