/**
 * The site roles people can be given on Users & Access, in the order the screen lists them, with
 * the names and help it shows. The screen, the loader and the actions all read them from here.
 *
 * `MEMBER` is shown as **Site Editor** (the access model's name for it); only the label changed.
 */

export const GRANTABLE_SITE_ROLES = ['ADMIN', 'MEMBER', 'SUBMITTER'] as const;
export type GrantableSiteRole = (typeof GRANTABLE_SITE_ROLES)[number];

export const SITE_ROLE_LABELS: Record<GrantableSiteRole, string> = {
  ADMIN: 'Admin',
  MEMBER: 'Site Editor',
  SUBMITTER: 'Submitter',
};

export const SITE_ROLE_HELP: Record<GrantableSiteRole, string> = {
  ADMIN: 'Full access: manage the site’s settings, users, submissions and publishing.',
  MEMBER:
    'Review and manage the site’s submissions; can’t publish them or change the site’s settings or users.',
  SUBMITTER: 'Start and update their own submissions; can’t see other submissions or settings.',
};

/** Highest first: someone holding several roles is shown with the first of them here. */
export function primarySiteRole(roles: readonly string[]): GrantableSiteRole | undefined {
  return GRANTABLE_SITE_ROLES.find((role) => roles.includes(role));
}

export function isGrantableSiteRole(role: string): role is GrantableSiteRole {
  return (GRANTABLE_SITE_ROLES as readonly string[]).includes(role);
}

/** A service account is an Admin or a Submitter, never a Site Editor. */
export const SERVICE_ACCOUNT_ROLES = ['ADMIN', 'SUBMITTER'] as const;
export type ServiceAccountRole = (typeof SERVICE_ACCOUNT_ROLES)[number];

export const SERVICE_ACCOUNT_ROLE_HELP: Record<ServiceAccountRole, string> = {
  ADMIN: 'Can do anything a site Admin can, including publishing.',
  SUBMITTER: 'Can start and update submissions, and nothing else on the site.',
};
