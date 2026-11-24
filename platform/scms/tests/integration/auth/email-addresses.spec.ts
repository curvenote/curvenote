/* eslint-disable import/no-extraneous-dependencies */
import { describe, test, expect, vi } from 'vitest';
import { Authenticator } from 'remix-auth';
import { uuidv7 } from 'uuidv7';
import {
  addEmailAddress,
  SIGN_IN_AGAIN,
  sendEmailAddressCode,
  confirmEmailVerificationCode,
  dbCreateUserWithPrimaryLinkedAccount,
  getPrismaClient,
  listEmailAddresses,
  makePrimaryEmailAddress,
  proveWithCode,
  registerEmailStrategy,
  removeEmailAddress,
  requestEmailSignIn,
  sendProofCode,
} from '@curvenote/scms-server';
import type { AuthenticatedUserWithProviderCookie } from '@curvenote/scms-server';
import { requestWith, sessionCookie } from './session';

/**
 * Several email addresses on one account, against the test database: each is an
 * `email` linked account, one of them primary. Adding, confirming, making primary and removing
 * act on the signed-in user's addresses, and any confirmed address signs in by email.
 */

const config = {
  api: { authCookieSecret: 'email-addresses-integration-test-secret' },
  auth: { email: { allowLogin: true, provisionNewUser: true } },
} as any;

const address = (name: string) => `email-addresses-${name}-${uuidv7()}@example.com`;

/** A user who signed up with Google, so their address is only `User.email`. */
async function googleUser() {
  const email = address('signup');
  const { id } = await dbCreateUserWithPrimaryLinkedAccount({
    email,
    primaryProvider: 'google',
    profile: { id: `google-${uuidv7()}`, email },
  });
  return { email, id };
}

/** A session cookie that signed in just now and proved an email address `minutesAgo` minutes ago. */
const provedCookie = (minutesAgo = 0) => sessionCookie({ provedMinutesAgo: minutesAgo });

/**
 * A request context for the user as they are in the database now; emails are captured. Its
 * session proved an address a moment ago, unless `cookie` says otherwise (null: no session).
 */
async function context(userId: string, cookie?: string | null) {
  const session = cookie === undefined ? await provedCookie() : cookie;
  const prisma = await getPrismaClient();
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { linkedAccounts: true },
  });
  const sendEmail = vi.fn();
  const ctx = {
    $config: config,
    asBaseUrl: (path: string) => `http://localhost${path}`,
    // The throttles read the client's IP from the request; there's none here, as in local dev.
    request: requestWith(session),
    sendEmail,
    user,
  } as any;
  const code = async () => {
    await vi.waitFor(() => expect(sendEmail).toHaveBeenCalled());
    const calls = sendEmail.mock.calls;
    return calls[calls.length - 1][0].templateProps.code as string;
  };
  return { ctx, code };
}

async function list(userId: string) {
  const prisma = await getPrismaClient();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  return listEmailAddresses(user);
}

/** Adds an address and confirms it with the code sent to it. */
async function addConfirmed(userId: string, email: string) {
  const add = await context(userId);
  expect(await addEmailAddress(add.ctx, email)).toMatchObject({ ok: true, email });
  const confirm = await context(userId);
  expect(await confirmEmailVerificationCode(confirm.ctx, email, await add.code())).toMatchObject({
    ok: true,
  });
}

/** Lets another code go to an address straight away (one a minute, otherwise). */
async function allowNewCode(email: string) {
  const prisma = await getPrismaClient();
  await prisma.emailSignIn.update({ where: { email }, data: { last_sent_at: null } });
}

function signIn(fields: Record<string, string>) {
  const auth = new Authenticator<AuthenticatedUserWithProviderCookie>();
  registerEmailStrategy(config, auth);
  const request = new Request('http://localhost/auth/email', {
    method: 'POST',
    body: new URLSearchParams(fields),
  });
  return auth.authenticate('email', request);
}

describe('Email addresses', () => {
  test('a user with only User.email has it as their primary address, not confirmed', async () => {
    const { email, id } = await googleUser();
    expect(await list(id)).toEqual([
      { address: email, confirmed: false, primary: true, added: null },
    ]);
  });

  test('adding an address keeps the signup address primary, and the new one waits for its code', async () => {
    const { email, id } = await googleUser();
    const second = address('second');
    const { ctx, code } = await context(id);

    expect(await addEmailAddress(ctx, second)).toMatchObject({ ok: true, email: second });
    expect(await code()).toMatch(/^\d{6}$/);
    expect(await list(id)).toMatchObject([
      { address: email, confirmed: false, primary: true },
      { address: second, confirmed: false, primary: false },
    ]);
  });

  test('confirming an added address leaves the primary as it is', async () => {
    const { email, id } = await googleUser();
    const second = address('second');
    await addConfirmed(id, second);

    expect(await list(id)).toMatchObject([
      { address: email, primary: true },
      { address: second, confirmed: true, primary: false },
    ]);
    const prisma = await getPrismaClient();
    expect((await prisma.user.findUniqueOrThrow({ where: { id } })).email).toBe(email);
  });

  test('only a confirmed address can become primary, and User.email follows it', async () => {
    const { id } = await googleUser();
    const confirmed = address('confirmed');
    const pending = address('pending');
    await addConfirmed(id, confirmed);
    await addEmailAddress((await context(id)).ctx, pending);

    const refused = await makePrimaryEmailAddress((await context(id)).ctx, pending);
    expect(refused.ok).toBe(false);

    expect(await makePrimaryEmailAddress((await context(id)).ctx, confirmed)).toEqual({
      ok: true,
      email: confirmed,
    });
    expect((await list(id))[0]).toMatchObject({ address: confirmed, primary: true });
    const prisma = await getPrismaClient();
    expect((await prisma.user.findUniqueOrThrow({ where: { id } })).email).toBe(confirmed);
  });

  test('adding another address needs a fresh code to a confirmed one first', async () => {
    const { id } = await googleUser();
    const first = address('first');
    await addConfirmed(id, first);
    const second = address('second');

    // No proof in this session, or one from too long ago: nothing is added.
    for (const cookie of [null, await provedCookie(11)]) {
      expect(await addEmailAddress((await context(id, cookie)).ctx, second)).toMatchObject({
        ok: false,
        proveWith: first,
      });
    }

    await allowNewCode(first);
    const bare = await context(id, null);
    expect(await sendProofCode(bare.ctx)).toMatchObject({ ok: true, email: first });
    const proved = await proveWithCode(bare.ctx, await bare.code());
    expect(proved.ok).toBe(true);
    const cookie = (proved as { headers: { 'Set-Cookie': string } }).headers['Set-Cookie'];

    const after = await context(id, cookie.split(';')[0]);
    expect(await addEmailAddress(after.ctx, second)).toMatchObject({ ok: true, email: second });
  });

  test('the primary address can’t be removed; another can', async () => {
    const { email, id } = await googleUser();
    const second = address('second');
    await addEmailAddress((await context(id)).ctx, second);

    expect((await removeEmailAddress((await context(id)).ctx, email)).ok).toBe(false);
    expect(await removeEmailAddress((await context(id)).ctx, second)).toEqual({
      ok: true,
      email: second,
      confirmed: false,
    });
    expect((await list(id)).map((e) => e.address)).toEqual([email]);
  });

  test('an address already on the account, or confirmed on another, can’t be added', async () => {
    const { email, id } = await googleUser();
    expect(await addEmailAddress((await context(id)).ctx, email)).toEqual({
      ok: false,
      message: 'That address is already on your account.',
    });

    const other = await googleUser();
    const taken = address('taken');
    await addConfirmed(other.id, taken);
    expect(await addEmailAddress((await context(id)).ctx, taken)).toEqual({
      ok: false,
      message: 'This address is confirmed on another account.',
    });
  });

  test('any confirmed address signs in by email, to its own account', async () => {
    const { id } = await googleUser();
    const primary = address('primary');
    const secondary = address('secondary');
    await addConfirmed(id, primary);
    await addConfirmed(id, secondary);
    await makePrimaryEmailAddress((await context(id)).ctx, primary);
    await allowNewCode(primary);
    await allowNewCode(secondary);

    for (const email of [primary, secondary]) {
      const via = await context(id);
      requestEmailSignIn(via.ctx, email);
      const user = await signIn({ intent: 'code', email, code: await via.code() });
      expect(user.userId).toBe(id);
    }
  });

  test('an address that isn’t confirmed yet doesn’t sign in, and makes no new account', async () => {
    const { id } = await googleUser();
    const pending = address('pending');
    await addEmailAddress((await context(id)).ctx, pending);
    await allowNewCode(pending);

    const via = await context(id);
    requestEmailSignIn(via.ctx, pending);
    const user = await signIn({ intent: 'code', email: pending, code: await via.code() });
    // New accounts are allowed here, so it signs up someone new, never into this account.
    expect(user.userId).not.toBe(id);
  });
});

describe('My Account: a first address needs a recent sign-in', () => {
  test('with no confirmed address, an old session can neither add an address nor send a code to one', async () => {
    const { email, id } = await googleUser();
    const old = await context(id, await sessionCookie({ signedInMinutesAgo: 31 }));
    const refused = { ok: false, message: SIGN_IN_AGAIN, signInAgain: true };
    expect(await addEmailAddress(old.ctx, address('mine'))).toEqual(refused);
    // The signup address is on the account, not confirmed: Confirm on its row.
    expect(await sendEmailAddressCode(old.ctx, email)).toEqual(refused);
    // Nothing was added or confirmed: the signup address is still the only one.
    const after = await list(id);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ address: email, confirmed: false, primary: true });
  });

  test('once an address is confirmed, the code to it is the proof, however old the session', async () => {
    const { id } = await googleUser();
    await addConfirmed(id, address('confirmed'));
    const old = await context(
      id,
      await sessionCookie({ signedInMinutesAgo: 120, provedMinutesAgo: 0 }),
    );
    const second = address('second');
    expect(await addEmailAddress(old.ctx, second)).toMatchObject({ ok: true, email: second });
  });
});
