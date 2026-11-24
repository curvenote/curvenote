import { getPrismaClient } from '../../../backend/prisma.server.js';
import { normalizeEmail } from './codes.server.js';

/**
 * Which account a proved address signs in to. `User.email` is whatever someone typed at signup,
 * so it never signs anyone in on its own: only an `email` linked account, or an address that
 * Google or Okta verified, does.
 */

/** Providers whose linked-account address the provider verified. */
export const VERIFIED_EMAIL_PROVIDERS = ['google', 'okta'];

export type EmailAuthOptions = {
  /** False: only system admins (with `adminLogin`) sign in this way, from /login/admin. */
  allowLogin?: boolean;
  provisionNewUser?: boolean;
  adminLogin?: boolean;
  ssoOnly?: string[];
  blockedDomains?: string[];
};

export type CandidateUser = {
  id: string;
  disabled: boolean;
  system_role: string;
  linkedAccounts: { provider: string; idAtProvider: string | null; pending: boolean }[];
};

/** What the database holds for an address. */
export type AddressLookup = {
  /** Users with an `email` linked account for it. */
  emailAccounts: CandidateUser[];
  /** Users with a Google or Okta linked account whose address it is. */
  verifiedAccounts: CandidateUser[];
  /** Whether some `User.email` is this address. */
  typedAtSignup: boolean;
};

export type Refusal =
  'blocked' | 'duplicate' | 'not-enabled' | 'no-account' | 'disabled' | 'service' | 'admin' | 'sso';

export type SignInDecision =
  | { kind: 'sign-in'; user: CandidateUser; link: boolean }
  | { kind: 'provision' }
  | { kind: 'refuse'; reason: Refusal; provider?: string };

const MAX_CANDIDATES = 2; // more than one is already a refusal

export async function lookupAddress(rawEmail: string): Promise<AddressLookup> {
  const email = normalizeEmail(rawEmail);
  const prisma = await getPrismaClient();
  const include = {
    linkedAccounts: { select: { provider: true, idAtProvider: true, pending: true } },
  };
  const select = { id: true, disabled: true, system_role: true, ...include };
  const [emailAccounts, verifiedAccounts, typed] = await Promise.all([
    prisma.user.findMany({
      where: {
        linkedAccounts: { some: { provider: 'email', idAtProvider: email, pending: false } },
      },
      select,
      take: MAX_CANDIDATES,
    }),
    prisma.user.findMany({
      where: {
        linkedAccounts: {
          some: {
            provider: { in: VERIFIED_EMAIL_PROVIDERS },
            email: { equals: email, mode: 'insensitive' },
            pending: false,
          },
        },
      },
      select,
      take: MAX_CANDIDATES,
    }),
    prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    }),
  ]);
  return { emailAccounts, verifiedAccounts, typedAtSignup: !!typed };
}

/** Whether to send a code to this address at all. Unknown addresses get nothing, unless new
 * accounts are allowed; when only admins may sign in, only an address the code would sign in
 * gets one. Either way the page says the same thing. */
export function mayReceiveCode(rawEmail: string, lookup: AddressLookup, options: EmailAuthOptions) {
  if (options.allowLogin === false) {
    return decideSignIn(rawEmail, lookup, options).kind === 'sign-in';
  }
  return (
    !!options.provisionNewUser ||
    lookup.emailAccounts.length > 0 ||
    lookup.verifiedAccounts.length > 0 ||
    lookup.typedAtSignup
  );
}

/** After the code or link is proved: who signs in, or why nobody does. */
/** Whether the address's domain is one that never signs in by email (`blockedDomains`). */
function isBlockedDomain(email: string, options: EmailAuthOptions) {
  const domain = email.split('@').pop() ?? '';
  return (options.blockedDomains ?? []).map((d) => d.trim().toLowerCase()).includes(domain);
}

/** The single-sign-on provider (`ssoOnly`) that keeps this account from signing in by email. */
function ssoProviderOf(
  linkedAccounts: { provider: string; pending: boolean }[],
  options: EmailAuthOptions,
) {
  return (options.ssoOnly ?? []).find((provider) =>
    linkedAccounts.some((a) => a.provider === provider && !a.pending),
  );
}

/**
 * Why turning on email sign-in for this address, on this account, would never work: the same
 * blocked-domain and single-sign-on rules sign-in applies (`decideSignIn`). Null when neither
 * stops it.
 */
export function emailLinkRefusal(
  rawEmail: string,
  linkedAccounts: { provider: string; pending: boolean }[],
  options: EmailAuthOptions,
): { reason: Refusal; provider?: string } | null {
  if (isBlockedDomain(normalizeEmail(rawEmail), options)) return { reason: 'blocked' };
  const sso = ssoProviderOf(linkedAccounts, options);
  return sso ? { reason: 'sso', provider: sso } : null;
}

export function decideSignIn(
  rawEmail: string,
  lookup: AddressLookup,
  options: EmailAuthOptions,
): SignInDecision {
  if (isBlockedDomain(normalizeEmail(rawEmail), options)) {
    return { kind: 'refuse', reason: 'blocked' };
  }

  let user: CandidateUser | undefined;
  let link = false;
  if (lookup.emailAccounts.length > 1) return { kind: 'refuse', reason: 'duplicate' };
  if (lookup.emailAccounts.length === 1) {
    user = lookup.emailAccounts[0];
  } else if (lookup.verifiedAccounts.length > 1) {
    return { kind: 'refuse', reason: 'duplicate' };
  } else if (lookup.verifiedAccounts.length === 1) {
    user = lookup.verifiedAccounts[0];
    // Added as another of their addresses, confirmed: any confirmed address signs in.
    link = true;
  } else if (lookup.typedAtSignup) {
    return { kind: 'refuse', reason: 'not-enabled' };
  } else {
    return options.provisionNewUser && options.allowLogin !== false
      ? { kind: 'provision' }
      : { kind: 'refuse', reason: 'no-account' };
  }

  if (user.disabled) return { kind: 'refuse', reason: 'disabled' };
  if (user.system_role === 'SERVICE' || user.system_role === 'SYSTEM_SERVICE') {
    return { kind: 'refuse', reason: 'service' };
  }
  if (user.system_role === 'ADMIN' && !options.adminLogin) {
    return { kind: 'refuse', reason: 'admin' };
  }
  if (user.system_role !== 'ADMIN' && options.allowLogin === false) {
    return { kind: 'refuse', reason: 'no-account' };
  }
  const sso = ssoProviderOf(user.linkedAccounts, options);
  if (sso) return { kind: 'refuse', reason: 'sso', provider: sso };
  return { kind: 'sign-in', user, link };
}

/** What a refusal says. Shown only after the code was proved, so it can be specific. */
export function refusalMessage(reason: Refusal, provider?: string): string {
  switch (reason) {
    case 'blocked':
      return "Addresses at this domain can't sign in with an email code. Sign in the way you usually do.";
    case 'duplicate':
      return 'More than one account uses this address, so we can’t tell which one to sign in to. Please contact support.';
    case 'not-enabled':
      return 'Email sign-in isn’t on for this account yet. Sign in the way you usually do, then turn it on in Settings › Linked accounts.';
    case 'no-account':
      return 'There’s no account for this address.';
    case 'admin':
      return 'Admin accounts can’t sign in with an email code. Sign in the way you usually do.';
    case 'sso':
      return `This account signs in with ${provider === 'okta' ? 'Okta' : (provider ?? 'single sign-on')}.`;
    case 'disabled':
    case 'service':
      return 'This account can’t sign in with an email code.';
  }
}
