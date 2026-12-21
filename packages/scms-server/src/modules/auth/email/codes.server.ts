import { randomInt } from 'node:crypto';
import { getConfig } from '../../../app-config.server.js';
import { getPrismaClient } from '../../../backend/prisma.server.js';
import { codeHmac, newNonce, sameHash, sha256, SIGN_IN_MAX_AGE_MS } from './tokens.server.js';

/**
 * Issuing and using sign-in codes and links. Only hashes are stored:
 * a code's is keyed with the server's secret (`codeHmac`), a link nonce's is plain, as the nonce
 * is long and random.
 */

/** Wrong codes allowed per address in an hour, across however many codes were sent. */
export const MAX_ATTEMPTS = 5;
export const ATTEMPT_WINDOW_MS = 60 * 60 * 1000;
/** One email a minute per address, and ten a day. */
export const RESEND_AFTER_MS = 60 * 1000;

/** Shown when a code dialog is sent with its boxes empty, before any try is counted. */
export const ENTER_CODE = 'Enter the 6-digit code from the email.';
export const MAX_SENDS_PER_DAY = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** The stored form of a code: keyed with the server's secret, so a leaked row is no use alone. */
const codeHash = async (email: string, code: string) =>
  codeHmac(`${email}:${code.trim()}`, (await getConfig()).api.authCookieSecret);
const since = (iso: string | null | undefined, now: Date) =>
  iso ? now.getTime() - new Date(iso).getTime() : Infinity;

/**
 * A new code and link for an address, replacing any live one. Null when the address has had an
 * email in the last minute, or ten today: the caller sends nothing, and says the same thing.
 */
export async function issueCode(
  rawEmail: string,
  now = new Date(),
): Promise<{ nonce: string; code: string } | null> {
  const email = normalizeEmail(rawEmail);
  const prisma = await getPrismaClient();
  const row = await prisma.emailSignIn.findUnique({ where: { email } });
  if (since(row?.last_sent_at, now) < RESEND_AFTER_MS) return null;

  const sendsFresh = since(row?.sends_window_start, now) > DAY_MS;
  const sends = sendsFresh ? 0 : (row?.sends ?? 0);
  if (sends >= MAX_SENDS_PER_DAY) return null;
  // Wrong codes count across codes for an hour, so asking for a new one doesn't buy guesses.
  const attemptsFresh = since(row?.window_start, now) > ATTEMPT_WINDOW_MS;

  const nonce = newNonce();
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  const at = now.toISOString();
  const data = {
    nonce_hash: sha256(nonce),
    code_hash: await codeHash(email, code),
    issued_at: at,
    last_sent_at: at,
    sends: sends + 1,
    ...(sendsFresh ? { sends_window_start: at } : {}),
    ...(attemptsFresh ? { attempts: 0, window_start: at } : {}),
  };

  if (!row) {
    try {
      await prisma.emailSignIn.create({ data: { email, ...data } });
    } catch (e: any) {
      if (e?.code === 'P2002') return null; // a parallel request won
      throw e;
    }
  } else {
    // Only if nothing was sent since we read the row: parallel requests send one email.
    const { count } = await prisma.emailSignIn.updateMany({
      where: { email, last_sent_at: row.last_sent_at },
      data,
    });
    if (count !== 1) return null;
  }
  return { nonce, code };
}

/**
 * A code that still works for the address (sent in the last 15 minutes, not yet used), and when
 * another may be sent; null when there's none.
 */
export async function liveCode(rawEmail: string, now = new Date()) {
  const prisma = await getPrismaClient();
  const row = await prisma.emailSignIn.findUnique({ where: { email: normalizeEmail(rawEmail) } });
  if (!row?.code_hash || since(row.issued_at, now) > SIGN_IN_MAX_AGE_MS) return null;
  const lastSent = new Date(row.last_sent_at ?? row.issued_at!).getTime();
  return { resendAt: new Date(lastSent + RESEND_AFTER_MS).toISOString() };
}

/** The six-digit code typed on the page. True once, for the right code, within 15 minutes. */
export async function consumeCode(rawEmail: string, code: string, now = new Date()) {
  const email = normalizeEmail(rawEmail);
  const prisma = await getPrismaClient();
  const row = await prisma.emailSignIn.findUnique({ where: { email } });
  if (!row?.code_hash || since(row.issued_at, now) > SIGN_IN_MAX_AGE_MS) return false;
  // Count the try before checking it, atomically: parallel guesses can't share one count.
  const { count } = await prisma.emailSignIn.updateMany({
    where: { email, code_hash: row.code_hash, attempts: { lt: MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  });
  if (count !== 1) return false;
  if (sameHash(row.code_hash, await codeHash(email, code))) {
    const cleared = await prisma.emailSignIn.updateMany({
      where: { email, code_hash: row.code_hash },
      // Proved: the wrong tries before this one no longer count.
      data: { nonce_hash: null, code_hash: null, attempts: 0, window_start: null },
    });
    return cleared.count === 1;
  }
  // Out of tries: the code is spent. The count stays, so a new code doesn't reset it.
  await prisma.emailSignIn.updateMany({
    where: { email, attempts: { gte: MAX_ATTEMPTS } },
    data: { nonce_hash: null, code_hash: null },
  });
  return false;
}

/** The link's nonce, from a sealed link already checked for age. True once. */
export async function consumeNonce(rawEmail: string, nonce: string) {
  const email = normalizeEmail(rawEmail);
  const prisma = await getPrismaClient();
  const { count } = await prisma.emailSignIn.updateMany({
    where: { email, nonce_hash: sha256(nonce) },
    data: { nonce_hash: null, code_hash: null, attempts: 0, window_start: null },
  });
  return count === 1;
}
