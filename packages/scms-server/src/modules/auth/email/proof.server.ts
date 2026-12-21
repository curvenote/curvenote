import type { Context } from '../../../backend/context.server.js';
import { getPrismaClient } from '../../../backend/prisma.server.js';
import { sessionStorageFactory } from '../../../session.server.js';
import { ENTER_CODE, liveCode } from './codes.server.js';
import { requestEmailCode, verifyEmailCode } from './sign-in.server.js';

/**
 * A fresh proof that the person in this session still holds the account's email: a code sent
 * to an address already confirmed on it, entered in the last ten minutes (or an email sign-in
 * that recent). Adding another address needs one, since a confirmed address signs in: a stolen
 * session can't add its own address without the code. The session records it as
 * `emailProvedAt`.
 */

export const PROOF_MAX_AGE_MS = 10 * 60 * 1000;

type Sent = { ok: true; email: string; resendAt?: string } | { ok: false; message: string };

/** The address a user proves themself with: their primary one if confirmed, else another confirmed one. */
export async function proofAddress(user: { id: string; primary_email?: string | null }) {
  const prisma = await getPrismaClient();
  const confirmed = await prisma.userLinkedAccount.findMany({
    where: { user_id: user.id, provider: 'email', pending: false },
    orderBy: { date_created: 'asc' },
    select: { id: true, idAtProvider: true },
  });
  const account = confirmed.find((a) => a.id === user.primary_email) ?? confirmed[0];
  return account?.idAtProvider ?? null;
}

async function session(request: Request) {
  const storage = await sessionStorageFactory();
  return { storage, session: await storage.getSession(request.headers.get('Cookie')) };
}

/**
 * The address to prove before adding another, or null when no proof is needed: the user has no
 * confirmed address yet (nothing to prove with), or this session proved one in the last ten
 * minutes.
 */
export async function proofNeeded(ctx: Context, now = new Date()) {
  const address = await proofAddress(ctx.user!);
  if (!address) return null;
  const provedAt = (await session(ctx.request)).session.get('emailProvedAt');
  const fresh = !!provedAt && now.getTime() - new Date(provedAt).getTime() <= PROOF_MAX_AGE_MS;
  return fresh ? null : address;
}

/**
 * How recently a session must have signed in to send a code to the account's first address. A
 * confirmed address signs in by email, so with none to prove with, a recent sign-in is the proof:
 * someone holding an old session can't add an address of their own and keep a way in. Longer than
 * `PROOF_MAX_AGE_MS`, so a new user can go through the signup checklist without signing in twice.
 */
export const FIRST_ADDRESS_SIGN_IN_MAX_AGE_MS = 30 * 60 * 1000;

/** What a refusal for an old sign-in says; the page offers to sign in again beside it. */
export const SIGN_IN_AGAIN =
  'For your security, sign in again before you confirm an email address.';

/**
 * Whether this session signed in too long ago to send a code to the account's first address:
 * the account has no confirmed address, and the session signed in more than
 * `FIRST_ADDRESS_SIGN_IN_MAX_AGE_MS` ago, or before sign-in times were recorded. An account with a
 * confirmed address proves itself with a code to it instead (`proofNeeded`).
 */
export async function signInTooOldForFirstAddress(ctx: Context, now = new Date()) {
  if (await proofAddress(ctx.user!)) return false;
  const signedInAt = (await session(ctx.request)).session.get('user')?.signedInAt;
  if (!signedInAt) return true;
  return now.getTime() - new Date(signedInAt).getTime() > FIRST_ADDRESS_SIGN_IN_MAX_AGE_MS;
}

/** Sends a code to the address the user proves themself with. */
export async function sendProofCode(ctx: Context): Promise<Sent> {
  const address = await proofAddress(ctx.user!);
  if (!address) return { ok: false, message: 'Your account has no confirmed address yet.' };
  const sent = await requestEmailCode(ctx, address);
  const live = await liveCode(address);
  if (!sent && !live) {
    return { ok: false, message: 'This address has had too many codes for now. Try again later.' };
  }
  return { ok: true, email: address, resendAt: live?.resendAt };
}

/**
 * Checks a code sent by `sendProofCode`. On success the session records the proof; the result
 * carries the cookie to set.
 */
export async function proveWithCode(
  ctx: Context,
  code: string,
): Promise<{ ok: true; headers: { 'Set-Cookie': string } } | { ok: false; message: string }> {
  const address = await proofAddress(ctx.user!);
  if (!address) return { ok: false, message: 'Your account has no confirmed address yet.' };
  if (!code.trim()) return { ok: false, message: ENTER_CODE };
  if (!(await verifyEmailCode(address, code))) {
    return { ok: false, message: 'That code didn’t work. Check it and try again.' };
  }
  const { storage, session: current } = await session(ctx.request);
  current.set('emailProvedAt', new Date().toISOString());
  return { ok: true, headers: { 'Set-Cookie': await storage.commitSession(current) } };
}
