import { uuidv7 } from 'uuidv7';
import type { Context } from '../../../backend/context.server.js';
import { getPrismaClient } from '../../../backend/prisma.server.js';
import { ENTER_CODE, liveCode, normalizeEmail } from './codes.server.js';
import { requestEmailCode, verifyEmailCode } from './sign-in.server.js';
import { CONFIRMED_ELSEWHERE, confirmedElsewhere } from './addresses.server.js';
import { SIGN_IN_AGAIN, signInTooOldForFirstAddress } from './proof.server.js';

/**
 * Verified email addresses. A user's address is verified once they enter a code sent to it: their
 * `email` linked account is pending until then, and not pending after. That account is also their
 * primary email (`User.primary_email`), and it signs them in by email where email sign-in is on.
 */

type WithLinkedAccounts = {
  linkedAccounts?: {
    id?: string;
    provider: string;
    pending: boolean;
    idAtProvider?: string | null;
  }[];
  primary_email?: string | null;
};

/** Whether the user has proved an email address with a code. */
export function hasVerifiedEmail(user: WithLinkedAccounts) {
  return !!user.linkedAccounts?.some((a) => a.provider === 'email' && !a.pending);
}

/**
 * Sends a code to an address the signed-in user wants to verify, and records it as their pending
 * `email` linked account until they enter the code. When it's too soon to send another, a code
 * sent earlier still works: that counts as sent, so the user goes on to enter it.
 */
export async function sendEmailVerificationCode(
  ctx: Context,
  rawEmail: string,
): Promise<
  | { ok: true; email: string; resendAt?: string }
  | { ok: false; message: string; signInAgain?: true }
> {
  const user = ctx.user!;
  const email = normalizeEmail(rawEmail);
  if (hasVerifiedEmail(user))
    return { ok: false, message: 'Your email address is already confirmed.' };
  // The account's first address: only a recent sign-in may send it a code.
  if (await signInTooOldForFirstAddress(ctx)) {
    return { ok: false, message: SIGN_IN_AGAIN, signInAgain: true };
  }
  if (await confirmedElsewhere(user.id, email)) {
    return { ok: false, message: CONFIRMED_ELSEWHERE };
  }
  const prisma = await getPrismaClient();
  const timestamp = new Date().toISOString();
  const fields = {
    idAtProvider: email,
    email,
    profile: { id: email, email },
    pending: true,
    date_modified: timestamp,
  };
  // None of the user's addresses is confirmed. Use this one if it's on the account; otherwise the
  // signup step is changing the address it asks about, so change their primary (or only) address,
  // rather than adding another beside it.
  const accounts = await prisma.userLinkedAccount.findMany({
    where: { user_id: user.id, provider: 'email' },
    orderBy: { date_created: 'asc' },
  });
  const target =
    accounts.find((a) => a.idAtProvider === email) ??
    accounts.find((a) => a.id === user.primary_email) ??
    accounts[0];
  if (target) {
    await prisma.userLinkedAccount.update({ where: { id: target.id }, data: fields });
  } else {
    await prisma.userLinkedAccount.create({
      data: {
        id: uuidv7(),
        user_id: user.id,
        provider: 'email',
        date_created: timestamp,
        date_linked: timestamp,
        ...fields,
      },
    });
  }
  const sent = await requestEmailCode(ctx, email);
  const live = await liveCode(email);
  if (!sent && !live) {
    return {
      ok: false,
      message: 'This address has had too many codes for now. Try again later.',
    };
  }
  return { ok: true, email, resendAt: live?.resendAt };
}

/**
 * Checks a code sent to one of the user's addresses (by signup or My Account). On
 * success its `email` linked account is no longer pending. It becomes the primary address when
 * the user has no primary yet, and `User.email` follows the primary address.
 */
export async function confirmEmailVerificationCode(
  ctx: Context,
  rawEmail: string,
  code: string,
): Promise<{ ok: true; email: string; primary: boolean } | { ok: false; message: string }> {
  if (!code.trim()) return { ok: false, message: ENTER_CODE };
  const user = ctx.user!;
  const email = normalizeEmail(rawEmail);
  const prisma = await getPrismaClient();
  const account = await prisma.userLinkedAccount.findUnique({
    where: { uniqueEmailAddress: { user_id: user.id, idAtProvider: email } },
  });
  if (!account) {
    return { ok: false, message: 'Send a code to this address first.' };
  }
  if (await confirmedElsewhere(user.id, email)) {
    return { ok: false, message: CONFIRMED_ELSEWHERE };
  }
  if (!(await verifyEmailCode(email, code))) {
    return { ok: false, message: 'That code didn’t work. Check it and try again.' };
  }
  const timestamp = new Date().toISOString();
  const latest = await prisma.user.findUnique({
    where: { id: user.id },
    select: { primary_email: true },
  });
  const primary = latest?.primary_email
    ? await prisma.userLinkedAccount.findUnique({
        where: { id: latest.primary_email },
        select: { id: true },
      })
    : null;
  const isPrimary = !primary || primary.id === account.id;
  try {
    await prisma.$transaction([
      prisma.userLinkedAccount.update({
        where: { id: account.id },
        data: { pending: false, date_linked: timestamp, date_modified: timestamp },
      }),
      prisma.user.update({
        where: { id: user.id },
        data: {
          ...(isPrimary ? { primary_email: account.id, email } : {}),
          date_modified: timestamp,
        },
      }),
    ]);
  } catch (e: any) {
    // Another account confirmed it a moment ago: one confirmed holder per address.
    if (e?.code === 'P2002') {
      return { ok: false, message: CONFIRMED_ELSEWHERE };
    }
    throw e;
  }
  return { ok: true, email, primary: isPrimary };
}

/**
 * Makes the user's verified `email` linked account their primary email, if they have one and no
 * primary email yet. For the other ways an address gets verified: signing in or up by email, and
 * turning on email sign-in in Settings.
 */
export async function dbEnsurePrimaryEmail(userId: string) {
  const prisma = await getPrismaClient();
  const account = await prisma.userLinkedAccount.findFirst({
    where: { user_id: userId, provider: 'email', pending: false },
    select: { id: true },
  });
  if (!account) return;
  await prisma.user.updateMany({
    where: { id: userId, primary_email: null },
    data: { primary_email: account.id },
  });
}
