import { uuidv7 } from 'uuidv7';
import type { Context } from '../../../backend/context.server.js';
import { getPrismaClient } from '../../../backend/prisma.server.js';
import { liveCode, normalizeEmail } from './codes.server.js';
import { requestEmailCode } from './sign-in.server.js';
import { SIGN_IN_AGAIN, proofNeeded, signInTooOldForFirstAddress } from './proof.server.js';

/**
 * A user's email addresses. Each is its own `email` linked account: pending until a code
 * sent to it is entered, confirmed after. Any confirmed address signs in by email.
 * `User.primary_email` names the primary one, which gets account email; `User.email` is kept
 * equal to it until it goes away.
 */

export type EmailAddress = {
  address: string;
  confirmed: boolean;
  primary: boolean;
  /** When it was added; null for an address that is only `User.email` so far. */
  added: string | null;
};

type Sent =
  | { ok: true; email: string; resendAt?: string }
  | { ok: false; message: string; signInAgain?: true };
type Done = { ok: true; email: string } | { ok: false; message: string };
type Removed = { ok: true; email: string; confirmed: boolean } | { ok: false; message: string };

/** What every check for an address confirmed on another account says (`confirmedElsewhere`). */
export const CONFIRMED_ELSEWHERE = 'This address is confirmed on another account.';

async function emailAccounts(userId: string) {
  const prisma = await getPrismaClient();
  return prisma.userLinkedAccount.findMany({
    where: { user_id: userId, provider: 'email' },
    orderBy: { date_created: 'asc' },
  });
}

async function accountFor(userId: string, email: string) {
  const prisma = await getPrismaClient();
  return prisma.userLinkedAccount.findUnique({
    where: { uniqueEmailAddress: { user_id: userId, idAtProvider: email } },
  });
}

/** The other user whose confirmed address this is, if any. */
export async function confirmedElsewhere(userId: string, email: string) {
  const prisma = await getPrismaClient();
  const account = await prisma.userLinkedAccount.findFirst({
    where: { provider: 'email', idAtProvider: email, pending: false, user_id: { not: userId } },
    select: { user_id: true },
  });
  return account?.user_id ?? null;
}

/** A new `email` linked account for an address, pending unless it is already proved. */
async function createEmailAccount(userId: string, email: string, pending: boolean) {
  const prisma = await getPrismaClient();
  const timestamp = new Date().toISOString();
  return prisma.userLinkedAccount.create({
    data: {
      id: uuidv7(),
      user_id: userId,
      provider: 'email',
      idAtProvider: email,
      email,
      profile: { id: email, email },
      pending,
      date_created: timestamp,
      date_modified: timestamp,
      date_linked: timestamp,
    },
  });
}

/**
 * Every address on the account: the primary first, then confirmed ones, then the rest by when
 * they were added. A user who has only `User.email` (no `email` linked account yet) has it as
 * their primary, not confirmed.
 */
export async function listEmailAddresses(user: {
  id: string;
  email?: string | null;
  primary_email?: string | null;
}): Promise<EmailAddress[]> {
  const accounts = await emailAccounts(user.id);
  if (accounts.length === 0) {
    return user.email
      ? [{ address: normalizeEmail(user.email), confirmed: false, primary: true, added: null }]
      : [];
  }
  const primaryId =
    accounts.find((a) => a.id === user.primary_email)?.id ??
    accounts.find((a) => !a.pending)?.id ??
    accounts[0].id;
  return accounts
    .map((a) => ({
      address: a.idAtProvider ?? a.email ?? '',
      confirmed: !a.pending,
      primary: a.id === primaryId,
      added: a.date_created,
    }))
    .sort(
      (a, b) =>
        Number(b.primary) - Number(a.primary) ||
        Number(b.confirmed) - Number(a.confirmed) ||
        (a.added ?? '').localeCompare(b.added ?? ''),
    );
}

/**
 * A user with only `User.email` gets it as their primary `email` linked account, not confirmed,
 * before another address is added beside it.
 */
async function keepSignupAddress(userId: string) {
  const prisma = await getPrismaClient();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, primary_email: true },
  });
  if (!user?.email || (await emailAccounts(userId)).length > 0) return;
  const email = normalizeEmail(user.email);
  try {
    const account = await createEmailAccount(userId, email, true);
    await prisma.user.updateMany({
      where: { id: userId, primary_email: null },
      data: { primary_email: account.id },
    });
  } catch (e: any) {
    if (e?.code !== 'P2002') throw e; // a parallel request made it
  }
}

/** Sends a code to an address, for a code dialog: one sent a moment ago counts as sent. */
async function sendCode(ctx: Context, email: string): Promise<Sent> {
  const sent = await requestEmailCode(ctx, email);
  const live = await liveCode(email);
  if (!sent && !live) {
    return { ok: false, message: 'This address has had too many codes for now. Try again later.' };
  }
  return { ok: true, email, resendAt: live?.resendAt };
}

/**
 * Adds an address to the signed-in user's account, not confirmed, and sends it a code. A user
 * who has a confirmed address proves it first (`proof.server.ts`): without a fresh proof this
 * adds nothing and names the address to prove.
 */
export async function addEmailAddress(
  ctx: Context,
  rawEmail: string,
): Promise<Sent | { ok: false; message: string; proveWith: string }> {
  const userId = ctx.user!.id;
  const email = normalizeEmail(rawEmail);
  const proveWith = await proofNeeded(ctx);
  if (proveWith) {
    return { ok: false, proveWith, message: 'Confirm it’s you before you add an address.' };
  }
  // No confirmed address to prove with: only a recent sign-in may add one.
  if (await signInTooOldForFirstAddress(ctx)) {
    return { ok: false, message: SIGN_IN_AGAIN, signInAgain: true };
  }
  await keepSignupAddress(userId);
  if (await accountFor(userId, email)) {
    return { ok: false, message: 'That address is already on your account.' };
  }
  if (await confirmedElsewhere(userId, email)) return { ok: false, message: CONFIRMED_ELSEWHERE };
  try {
    await createEmailAccount(userId, email, true);
  } catch (e: any) {
    if (e?.code === 'P2002') {
      return { ok: false, message: 'That address is already on your account.' };
    }
    throw e;
  }
  return sendCode(ctx, email);
}

/** Sends a new code to an address on the account that isn't confirmed yet. */
export async function sendEmailAddressCode(ctx: Context, rawEmail: string): Promise<Sent> {
  const userId = ctx.user!.id;
  const email = normalizeEmail(rawEmail);
  await keepSignupAddress(userId);
  const account = await accountFor(userId, email);
  if (!account) return { ok: false, message: 'That address isn’t on your account.' };
  if (!account.pending) return { ok: false, message: 'That address is already confirmed.' };
  if (await confirmedElsewhere(userId, email)) return { ok: false, message: CONFIRMED_ELSEWHERE };
  if (await signInTooOldForFirstAddress(ctx)) {
    return { ok: false, message: SIGN_IN_AGAIN, signInAgain: true };
  }
  return sendCode(ctx, email);
}

/** Makes a confirmed address the primary one, which gets account email. */
export async function makePrimaryEmailAddress(ctx: Context, rawEmail: string): Promise<Done> {
  const userId = ctx.user!.id;
  const email = normalizeEmail(rawEmail);
  const account = await accountFor(userId, email);
  if (!account) return { ok: false, message: 'That address isn’t on your account.' };
  if (account.pending) {
    return { ok: false, message: 'Confirm this address before you make it your primary one.' };
  }
  const prisma = await getPrismaClient();
  await prisma.user.update({
    where: { id: userId },
    data: { primary_email: account.id, email, date_modified: new Date().toISOString() },
  });
  return { ok: true, email };
}

/** Removes an address from the account. The primary one can't be removed. */
export async function removeEmailAddress(ctx: Context, rawEmail: string): Promise<Removed> {
  const userId = ctx.user!.id;
  const email = normalizeEmail(rawEmail);
  const [account, addresses] = await Promise.all([
    accountFor(userId, email),
    listEmailAddresses({ id: userId, primary_email: ctx.user!.primary_email }),
  ]);
  if (!account) return { ok: false, message: 'That address isn’t on your account.' };
  if (addresses.find((a) => a.address === email)?.primary) {
    return {
      ok: false,
      message: 'Your primary address can’t be removed. Make another one primary first.',
    };
  }
  const prisma = await getPrismaClient();
  await prisma.userLinkedAccount.delete({ where: { id: account.id } });
  return { ok: true, email, confirmed: !account.pending };
}

/**
 * Records an address that signing in proved (a Google- or Okta-verified one): a confirmed
 * `email` linked account, made primary if the user has no primary address yet.
 */
export async function dbAddConfirmedEmailAddress(userId: string, rawEmail: string) {
  const email = normalizeEmail(rawEmail);
  const prisma = await getPrismaClient();
  const timestamp = new Date().toISOString();
  // Not an upsert: its ON CONFLICT can't name `uniqueEmailAddress`, a partial index, so
  // Postgres refuses it. A parallel create still fails on the index (P2002).
  const existing = await accountFor(userId, email);
  const account = existing
    ? await prisma.userLinkedAccount.update({
        where: { id: existing.id },
        data: { pending: false, date_linked: timestamp, date_modified: timestamp },
      })
    : await prisma.userLinkedAccount.create({
        data: {
          id: uuidv7(),
          user_id: userId,
          provider: 'email',
          idAtProvider: email,
          email,
          profile: { id: email, email },
          pending: false,
          date_created: timestamp,
          date_modified: timestamp,
          date_linked: timestamp,
        },
      });
  await prisma.user.updateMany({
    where: { id: userId, primary_email: null },
    data: { primary_email: account.id, email },
  });
  return account;
}
