/* eslint-disable import/no-extraneous-dependencies */
import { describe, test, expect, vi } from 'vitest';
import { Authenticator } from 'remix-auth';
import { uuidv7 } from 'uuidv7';
import {
  dbCreateUserWithPrimaryLinkedAccount,
  registerEmailStrategy,
  requestEmailCode,
  requestEmailSignIn,
  verifyEmailCode,
} from '@curvenote/scms-server';
import type { AuthenticatedUserWithProviderCookie } from '@curvenote/scms-server';

/**
 * Email sign-in end to end against the test database, with email sign-in on: asking for a code
 * sends one, and the code or the link in that email signs in, once. Email sign-in is off in the
 * test config, so the persona sweeps list its routes as skipped and point here.
 */

const config = {
  api: { authCookieSecret: 'email-sign-in-integration-test-secret' },
  auth: { email: { allowLogin: true, provisionNewUser: false } },
} as any;

/** A user whose email sign-in is on for a fresh address. */
async function emailUser() {
  const email = `email-sign-in-${uuidv7()}@example.com`;
  const user = await dbCreateUserWithPrimaryLinkedAccount({
    email,
    primaryProvider: 'email',
    profile: { id: email, email },
  });
  return { email, userId: user.id };
}

/** Just enough of a request context to send a code; the email is captured, not sent. */
function context() {
  const sendEmail = vi.fn();
  const ctx = {
    $config: config,
    asBaseUrl: (path: string) => `http://localhost${path}`,
    // The throttles read the client's IP from the request; there's none here, as in local dev.
    request: new Request('http://localhost/'),
    sendEmail,
  } as any;
  /** The props of the one email sent, once it has been. */
  const sent = async () => {
    await vi.waitFor(() => expect(sendEmail).toHaveBeenCalledTimes(1));
    return sendEmail.mock.calls[0][0] as {
      to: string;
      templateProps: { code: string; link?: string };
    };
  };
  return { ctx, sent };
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

describe('Email sign-in', () => {
  test('the code in the sign-in email signs in, once', async () => {
    const { email, userId } = await emailUser();
    const { ctx, sent } = context();

    requestEmailSignIn(ctx, email);
    const message = await sent();
    expect(message.to).toBe(email);
    expect(message.templateProps.code).toMatch(/^\d{6}$/);

    const user = await signIn({ intent: 'code', email, code: message.templateProps.code });
    expect(user.userId).toBe(userId);
    expect(user.provider).toBe('email');

    await expect(
      signIn({ intent: 'code', email, code: message.templateProps.code }),
    ).rejects.toMatchObject({ name: 'EmailSignInError' });
  });

  test('the link in the sign-in email signs in, once', async () => {
    const { email, userId } = await emailUser();
    const { ctx, sent } = context();

    requestEmailSignIn(ctx, email);
    const { link } = (await sent()).templateProps;
    const token = new URL(link!).searchParams.get('token')!;

    const user = await signIn({ intent: 'link', token });
    expect(user.userId).toBe(userId);

    await expect(signIn({ intent: 'link', token })).rejects.toMatchObject({
      name: 'EmailSignInError',
    });
  });

  test('a wrong code does not sign in', async () => {
    const { email } = await emailUser();
    const { ctx, sent } = context();

    requestEmailSignIn(ctx, email);
    const { code } = (await sent()).templateProps;
    const wrong = code === '000000' ? '111111' : '000000';

    await expect(signIn({ intent: 'code', email, code: wrong })).rejects.toMatchObject({
      name: 'EmailSignInError',
    });
  });

  test('an address is confirmed on one account at most', async () => {
    const { email } = await emailUser();
    await expect(
      dbCreateUserWithPrimaryLinkedAccount({
        email,
        primaryProvider: 'email',
        profile: { id: email, email },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  test('a code sent from Settings confirms the address, once', async () => {
    const { email } = await emailUser();
    const { ctx, sent } = context();

    expect(await requestEmailCode(ctx, email)).toBe(true);
    const { code, link } = (await sent()).templateProps;
    expect(link).toBeUndefined();

    expect(await verifyEmailCode(email, code)).toBe(true);
    expect(await verifyEmailCode(email, code)).toBe(false);
  });
});
