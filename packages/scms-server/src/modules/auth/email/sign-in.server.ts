import { waitUntil } from '@vercel/functions';
import { KnownResendEvents, signInEmailSubject } from '@curvenote/scms-core/server';
import type { Context } from '../../../backend/context.server.js';
import { lookupAddress, mayReceiveCode } from './accounts.server.js';
import { consumeCode, issueCode, normalizeEmail } from './codes.server.js';
import { maySendCode } from './throttle.server.js';
import { createLinkToken, readLinkToken } from './tokens.server.js';

/**
 * Sends a sign-in code and link to an address, if it may sign in or sign up. Returns before
 * anything is looked up or sent, so the answer, and how long it takes, is the same for every
 * address.
 */
export function requestEmailSignIn(ctx: Context, rawEmail: string, returnTo?: string | null) {
  const email = normalizeEmail(rawEmail);
  waitUntil(
    sendSignInEmail(ctx, email, returnTo ?? undefined).catch((error) =>
      console.error('[email sign-in] could not send a code', error),
    ),
  );
}

async function sendSignInEmail(ctx: Context, email: string, returnTo?: string) {
  const options = {
    ...ctx.$config.auth?.email,
    allowLogin: !!ctx.$config.auth?.email?.allowLogin,
  };
  if (!mayReceiveCode(email, await lookupAddress(email), options)) return;
  if (!(await maySendCode(ctx.request))) return;
  const issued = await issueCode(email);
  if (!issued) return;
  const token = createLinkToken(
    { email, nonce: issued.nonce, issuedAt: Date.now(), returnTo },
    ctx.$config.api.authCookieSecret,
  );
  await sendCode(ctx, email, issued.code, {
    link: ctx.asBaseUrl(`/auth/email/callback?token=${encodeURIComponent(token)}`),
  });
}

/**
 * Sends a code, and no link, to an address for someone who is signed in: to confirm an address
 * before turning on email sign-in for it, or to ask for a fresh proof before something
 * sensitive. False when the address has had a code in the last minute, or ten today, or this
 * client or everyone has had too many codes (`throttle.server.ts`).
 */
export async function requestEmailCode(ctx: Context, rawEmail: string): Promise<boolean> {
  const email = normalizeEmail(rawEmail);
  if (!(await maySendCode(ctx.request))) return false;
  const issued = await issueCode(email);
  if (!issued) return false;
  await sendCode(ctx, email, issued.code, {});
  return true;
}

/** Checks a code sent by `requestEmailCode` (or a sign-in code). True once. */
export function verifyEmailCode(rawEmail: string, code: string) {
  return consumeCode(rawEmail, code);
}

async function sendCode(ctx: Context, email: string, code: string, { link }: { link?: string }) {
  if (process.env.NODE_ENV === 'development') {
    // Development emails go to Mailpit (see $sendRawEmail); the log still has the code if it's down.
    console.log(`[email sign-in] code ${code}${link ? `, or ${link}` : ''}`);
  }
  await ctx.sendEmail({
    eventType: KnownResendEvents.EMAIL_SIGN_IN,
    to: email,
    subject: signInEmailSubject(ctx.$config.app?.branding),
    templateProps: { code, link, email },
    ignoreUnsubscribe: true,
  });
}

/** Whether a link from the email is still good, without using it (for the confirm page). */
export function checkEmailSignInLink(ctx: Context, token: string) {
  const read = readLinkToken(token, ctx.$config.api.authCookieSecret);
  return read.ok ? { ok: true as const, returnTo: read.claims.returnTo } : read;
}
