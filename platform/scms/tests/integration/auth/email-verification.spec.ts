/* eslint-disable import/no-extraneous-dependencies */
import { describe, test, expect, vi } from 'vitest';
import { uuidv7 } from 'uuidv7';
import {
  confirmEmailVerificationCode,
  dbCreateUserWithPrimaryLinkedAccount,
  ENTER_CODE,
  getPrismaClient,
  sendEmailVerificationCode,
  SIGN_IN_AGAIN,
} from '@curvenote/scms-server';
import { requestWith, sessionCookie } from './session';

/**
 * Verifying an email address against the test database: sending a code records a
 * pending `email` linked account, and the right code makes it verified and the primary email.
 */

const config = {
  api: { authCookieSecret: 'email-verification-integration-test-secret' },
  app: { emailVerification: { enabled: true } },
} as any;

/** A user who signed up with another provider, so has no `email` linked account. */
async function googleUser() {
  const email = `email-verification-${uuidv7()}@example.com`;
  const { id } = await dbCreateUserWithPrimaryLinkedAccount({
    email,
    primaryProvider: 'google',
    profile: { id: `google-${uuidv7()}`, email },
  });
  return { email, id };
}

/** A request context for the user as they are in the database now; emails are captured. */
async function context(userId: string, cookie?: string) {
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
    // A session that signed in just now: confirming a first address needs a recent sign-in.
    request: requestWith(cookie ?? (await sessionCookie())),
    sendEmail,
    user,
  } as any;
  const code = async () => {
    await vi.waitFor(() => expect(sendEmail).toHaveBeenCalled());
    const calls = sendEmail.mock.calls;
    return calls[calls.length - 1][0].templateProps.code as string;
  };
  return { ctx, code, sendEmail };
}

async function emailAccount(userId: string) {
  const prisma = await getPrismaClient();
  return prisma.userLinkedAccount.findFirst({ where: { user_id: userId, provider: 'email' } });
}

describe('Email verification', () => {
  test('a code makes the address a verified, primary email', async () => {
    const { email, id } = await googleUser();
    const { ctx, code } = await context(id);

    expect(await sendEmailVerificationCode(ctx, email)).toMatchObject({ ok: true, email });
    expect(await emailAccount(id)).toMatchObject({ idAtProvider: email, pending: true });

    const confirm = await context(id);
    expect(await confirmEmailVerificationCode(confirm.ctx, email, await code())).toEqual({
      ok: true,
      email,
      primary: true,
    });

    const account = await emailAccount(id);
    expect(account).toMatchObject({ idAtProvider: email, pending: false });
    const prisma = await getPrismaClient();
    const user = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(user.primary_email).toBe(account!.id);
  });

  test('asking again within a minute goes on to the code sent before', async () => {
    const { email, id } = await googleUser();
    const { ctx } = await context(id);
    const first = await sendEmailVerificationCode(ctx, email);
    const again = await sendEmailVerificationCode((await context(id)).ctx, email);

    expect(first).toMatchObject({ ok: true, email, resendAt: expect.any(String) });
    expect(again).toEqual(first);
    expect(ctx.sendEmail).toHaveBeenCalledTimes(1);
  });

  test('a wrong code leaves the address pending', async () => {
    const { email, id } = await googleUser();
    const { ctx, code } = await context(id);

    await sendEmailVerificationCode(ctx, email);
    const wrong = (await code()) === '000000' ? '111111' : '000000';
    const result = await confirmEmailVerificationCode((await context(id)).ctx, email, wrong);

    expect(result.ok).toBe(false);
    expect(await emailAccount(id)).toMatchObject({ pending: true });
  });

  test('an empty code asks for the code, and the right one still works after it', async () => {
    const { email, id } = await googleUser();
    const { ctx, code } = await context(id);

    await sendEmailVerificationCode(ctx, email);
    expect(await confirmEmailVerificationCode((await context(id)).ctx, email, '')).toEqual({
      ok: false,
      message: ENTER_CODE,
    });
    const prisma = await getPrismaClient();
    const row = await prisma.emailSignIn.findUnique({ where: { email } });
    expect(row?.attempts).toBe(0);
    expect(
      (await confirmEmailVerificationCode((await context(id)).ctx, email, await code())).ok,
    ).toBe(true);
  });

  test('an address verified on another account is refused', async () => {
    const first = await googleUser();
    const { ctx, code } = await context(first.id);
    await sendEmailVerificationCode(ctx, first.email);
    await confirmEmailVerificationCode((await context(first.id)).ctx, first.email, await code());

    const second = await googleUser();
    const result = await sendEmailVerificationCode((await context(second.id)).ctx, first.email);

    expect(result).toEqual({ ok: false, message: 'This address is confirmed on another account.' });
  });

  test('two accounts waiting on one address: the first to confirm keeps it', async () => {
    const first = await googleUser();
    const second = await googleUser();
    const email = first.email;
    const a = await context(first.id);
    await sendEmailVerificationCode(a.ctx, email);
    const codeA = await a.code();
    // The second account asks for the address a minute later (one email a minute per address).
    const prisma = await getPrismaClient();
    await prisma.emailSignIn.update({ where: { email }, data: { last_sent_at: null } });
    const b = await context(second.id);
    expect(await sendEmailVerificationCode(b.ctx, email)).toMatchObject({ ok: true, email });
    const codeB = await b.code();

    expect(
      await confirmEmailVerificationCode((await context(second.id)).ctx, email, codeB),
    ).toEqual({ ok: true, email, primary: true });
    expect(await confirmEmailVerificationCode((await context(first.id)).ctx, email, codeA)).toEqual(
      { ok: false, message: 'This address is confirmed on another account.' },
    );
    expect(await emailAccount(first.id)).toMatchObject({ pending: true });
  });
});

describe('A first address needs a recent sign-in', () => {
  test('a session that signed in over half an hour ago, or before sign-in times were kept, is asked to sign in again', async () => {
    for (const signedInMinutesAgo of [31, null]) {
      const { email, id } = await googleUser();
      const { ctx, sendEmail } = await context(id, await sessionCookie({ signedInMinutesAgo }));
      expect(await sendEmailVerificationCode(ctx, email)).toEqual({
        ok: false,
        message: SIGN_IN_AGAIN,
        signInAgain: true,
      });
      expect(sendEmail).not.toHaveBeenCalled();
      expect(await emailAccount(id)).toBeNull();
    }
  });

  test('a session that signed in within half an hour sends the code', async () => {
    const { email, id } = await googleUser();
    const { ctx, code } = await context(id, await sessionCookie({ signedInMinutesAgo: 29 }));
    expect(await sendEmailVerificationCode(ctx, email)).toMatchObject({ ok: true, email });
    expect(await code()).toMatch(/^\d{6}$/);
  });
});
