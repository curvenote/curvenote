/**
 * What each sign-in provider is for, said on Linked Accounts' "Add an account" cards. Providers not listed
 * here still show, with the general line.
 */
export const PROVIDER_COPY: Record<string, { why: string }> = {
  orcid: {
    why: 'Sign in with your ORCID iD.',
  },
  google: {
    why: 'Sign in with your Google account.',
  },
  github: {
    why: 'Sign in with your GitHub account.',
  },
  bluesky: {
    why: 'Sign in with your Bluesky handle.',
  },
  okta: {
    why: 'Sign in through your institution.',
  },
  'firebase-email': {
    why: 'Sign in with your email address and a password.',
  },
};

/** Providers whose badge is a logo with the name in it, so the page doesn't say it again. */
const NAMED_LOGOS = new Set(['orcid']);

export const logoHasName = (provider: string) => NAMED_LOGOS.has(provider);

const GENERAL = { why: 'Another way to sign in.' };

export const copyFor = (provider: string) => PROVIDER_COPY[provider] ?? GENERAL;

/**
 * Why a provider can't be linked from Linked Accounts, or null when it can. Email addresses are
 * added in My Account, with a code, not linked here.
 */
export function linkProblem(provider: string): string | null {
  if (provider === 'email') return 'Email addresses are added in My Account.';
  return null;
}

/**
 * Whether an account can be unlinked: never the primary sign-in, never the only one. The
 * action checks this too, so it holds whatever the page shows.
 */
export function unlinkProblem(
  provider: string,
  primaryProvider: string | null,
  linkedCount: number,
): string | null {
  // Email addresses sign in by email, and My Account manages them.
  if (provider === 'email') return 'Email addresses are added and removed in My Account.';
  if (linkedCount <= 1) return 'Your only sign-in. Link another account first.';
  if (provider === primaryProvider) return 'Your primary sign-in can’t be unlinked.';
  return null;
}

/**
 * Whether an account can become the primary sign-in: it has to be linked (not still linking),
 * and not primary already. The action checks this too.
 */
export function primaryProblem(
  provider: string,
  primaryProvider: string | null,
  accounts: { provider: string; pending: boolean }[],
): string | null {
  if (!accounts.some((a) => a.provider === provider && !a.pending)) {
    return 'That account is not linked.';
  }
  if (provider === primaryProvider) return 'It’s already your primary sign-in.';
  return null;
}
