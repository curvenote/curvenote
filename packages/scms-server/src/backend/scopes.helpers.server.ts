import type { WorkRole } from '@curvenote/scms-db';
import type { UserDBO, UserWithRolesDBO } from './db.types.js';
import {
  resolveSiteSubmitScope,
  site as siteScope,
  system,
  type SiteSubmitScopeExtension,
} from '@curvenote/scms-core/server';
import {
  hasSiteScope,
  hasWorkScope,
  getDefaultSystemRoleScopes,
  getSiteRoleScopes,
  isSystemScope,
  systemRoleMayHoldSystemScopes,
} from './roles.server.js';

function getLoadedSystemScopes(
  user: Pick<UserDBO, 'system_role'> & { system_scopes?: unknown },
): string[] {
  const loadedScopes = user.system_scopes;
  if (Array.isArray(loadedScopes) && loadedScopes.every((scope) => typeof scope === 'string')) {
    return allowedSystemRoleScopes(user.system_role, loadedScopes);
  }
  return getDefaultSystemRoleScopes(user.system_role);
}

/**
 * Drop `system:*` scopes from a system role that may not hold them, so a `SystemRoleScope` row
 * edited to give e.g. USER `system:admin` grants nothing.
 */
export function allowedSystemRoleScopes(
  role: UserDBO['system_role'] | null | undefined,
  scopes: string[],
): string[] {
  if (systemRoleMayHoldSystemScopes(role)) return scopes;
  return scopes.filter((scope) => !isSystemScope(scope));
}

/**
 * Return true if user exists and has specified scope on the site or
 * if they are a system admin
 *
 * Otherwise returns false.
 */
export function userHasSiteScope(
  user: UserWithRolesDBO | undefined,
  scope: string,
  siteId: string,
): boolean {
  if (!user) return false;
  if (getLoadedSystemScopes(user).includes(system.admin)) return true;
  const siteRoles = user.site_roles.filter((sr) => sr.site_id === siteId).map(({ role }) => role);
  const rolesWithScope = siteRoles.filter((siteRole) => hasSiteScope(siteRole, scope));
  return rolesWithScope.length > 0;
}

/**
 * Returns true only if the user has ALL of the requested site scopes.
 *
 * For site-scoped checks, if `siteId` is provided it will be used
 * for all scope checks.
 */
export function userHasSiteScopes(
  user: UserWithRolesDBO | undefined,
  scopes: string[],
  siteId: string,
): boolean {
  return scopes.every((scope) => userHasSiteScope(user, scope, siteId));
}

/**
 * ⚠️  IMPORTANT: Consider using userHasSiteScope or userHasWorkScope when specifically checking for site or work scopes
 *
 * Returns true if the user exists and has the specified scope, or if they are a system admin.
 *
 * Site-scoped behavior:
 * - If `scope` is of the form `site:...:SITE_NAME`, the check is performed against roles for `SITE_NAME`.
 * - If an optional `siteName` (aka `theSiteName`) is supplied, that is used and the scope is assumed to be a raw site scope e.g site:read or site:collections:list.
 *
 * Otherwise returns false.
 */
export function userHasScope(
  user: UserWithRolesDBO | null | undefined,
  scope: string,
  siteName?: string,
  opts: {
    ignoreSystemAdmin?: boolean;
  } = {},
): boolean {
  if (!user) return false;
  // System admins can do anything
  const systemScopes = getLoadedSystemScopes(user);
  if (!opts.ignoreSystemAdmin && systemScopes.includes(system.admin)) return true;
  // System roles may grant app-level scopes
  if (systemScopes.includes(scope)) return true;

  // Check for required scopes via the UserRole/Role assignment
  const userRoleScopes = getUserRoleScopes(user);
  if (userRoleScopes.includes(scope)) return true;

  // FUTURE: This will move the access table and uniformly handle site/work/user scopes
  if (scope.startsWith('site:') && (user.site_roles ?? []).length > 0) {
    // Branch 1: explicit site override provided; `scope` is assumed to be a raw site scope
    if (siteName) {
      const siteRoles = user.site_roles
        .filter((sr) => sr.site.name === siteName)
        .map(({ role }) => role);
      if (siteRoles.length === 0) return false;

      const rolesWithScope = siteRoles.filter((siteRole) => hasSiteScope(siteRole, scope));
      return rolesWithScope.length > 0;
    }

    // Branch 2: infer site name from the scope and compute the raw scope
    const scopeParts = scope.split(':');
    const theSiteName = scopeParts[scopeParts.length - 1];
    if (!theSiteName) return false;

    const siteRoles = user.site_roles
      .filter((sr) => sr.site.name === theSiteName)
      .map(({ role }) => role);
    if (siteRoles.length === 0) return false;

    const rawScope = scope.split(':').slice(0, -1).join(':');
    const rolesWithScope = siteRoles.filter((siteRole) => hasSiteScope(siteRole, rawScope));
    return rolesWithScope.length > 0;
  }
  return false;
}

/**
 * Returns true only if the user has ALL of the requested scopes.
 *
 * For site-scoped checks, if `siteName` (aka `theSiteName`) is provided it will be used
 * as an override for the site parsed from each `site:*` scope string.
 */
export function userHasScopes(
  user: UserWithRolesDBO | null | undefined,
  scopes: string[],
  siteName?: string,
): boolean {
  return scopes.every((scope) => userHasScope(user, scope, siteName));
}

/**
 * Extract scopes from user.roles (UserRole/Role assignments).
 * Defensively handles the scopes field - only adds if it's an array of strings.
 * Custom roles never grant `system:*` scopes, so any stored on a role are dropped.
 *
 * @param user - User with roles
 * @returns Array of scopes from user.roles
 */
function getUserRoleScopes(user: UserWithRolesDBO): string[] {
  return (user.roles || []).reduce((acc, r) => {
    // Defensively handle the scopes field - only add if it's an array of strings
    const scopes = r.role.scopes;
    if (Array.isArray(scopes) && scopes.every((s) => typeof s === 'string')) {
      return [...acc, ...scopes.filter((s) => !isSystemScope(s))];
    }
    return acc;
  }, [] as string[]);
}

/**
 * Get a complete set of all user scopes, including system, site, and user role scopes, where
 * site scopes have been extended using the site name
 *
 * @param user
 * @returns
 */
export function getUserScopesSet(user: UserWithRolesDBO): Set<string> {
  const systemScopes = getLoadedSystemScopes(user);
  const siteScopes = user.site_roles.flatMap((sr) => {
    return getSiteRoleScopes(sr.role).map((scope) => `${scope}:${sr.site.name}`);
  });
  const userRoleScopes = getUserRoleScopes(user);
  return new Set([...systemScopes, ...siteScopes, ...userRoleScopes]);
}

/**
 * Return true if user exists and has specified scope on the work or
 * if they are a system admin.
 *
 * Otherwise returns false.
 */
export function userHasWorkScope(
  user:
    | (UserDBO & {
        work_roles: { work_id: string; user_id: string; role: WorkRole }[];
      })
    | undefined,
  scope: string,
  workId?: string | null,
): boolean {
  if (!user) return false;
  if (getLoadedSystemScopes(user).includes(system.admin)) return true;
  if (workId) {
    const workRoles = user.work_roles.filter((sr) => sr.work_id === workId).map(({ role }) => role);
    return !!workRoles.find((workRole) => hasWorkScope(workRole, scope));
  }
  return false;
}

type SubmitGateSite = { name: string; private: boolean; restricted: boolean; external: boolean };

/**
 * Whether a user may submit to a site, or start a draft submission for it.
 *
 * An external site is an integration that an extension operates: only the scope that extension
 * names through `getSiteSubmitScope` lets a user submit, and site roles play no part. An external
 * site that no extension gates is closed to everyone. Any other site is open when it is public
 * with open submissions, and otherwise needs `site.submissions.create` on the site.
 */
export function userCanSubmitToSite(
  user: UserWithRolesDBO | null | undefined,
  site: SubmitGateSite,
  extensions: SiteSubmitScopeExtension[],
): boolean {
  if (site.external) {
    const scope = resolveSiteSubmitScope(extensions, site.name);
    return !!scope && userHasScope(user, scope);
  }
  if (!site.private && !site.restricted) {
    return true;
  }
  return userHasScope(user, siteScope.submissions.create, site.name);
}
