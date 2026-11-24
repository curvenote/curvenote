import type { WorkRole } from '@curvenote/scms-db';
import type { UserDBO, UserWithRolesDBO } from './db.types.js';
import {
  SCOPE_ALIASES,
  canonicalScope,
  error403,
  resolveSiteSubmitScope,
  site as siteScope,
  system,
  type SiteSubmitScopeExtension,
} from '@curvenote/scms-core/server';
import { hasSiteScope, hasWorkScope, getSiteRoleScopes } from './roles.server.js';
import {
  allowedSystemRoleScopes,
  customRoleScopes,
  effectiveSystemScopes,
} from './authz/systemScopes.server.js';
import {
  needForUserHasScope,
  needForUserHasSiteScope,
  needForUserHasWorkScope,
} from './authz/legacyNeeds.server.js';
import {
  authzEnforceMode,
  isAuthzShadowOn,
  shadowCheck,
  shadowCheckAny,
  type AuthzEnforceHelper,
  type AuthzEnforceMode,
} from './authz/shadow.server.js';
import { decide } from './authz/authorize.js';
import { currentAnonScopes } from './authz/anonScopes.server.js';
import { anonymousPrincipal, principalForUser } from './authz/principal.server.js';
import type { Need, PrincipalUser, ResourceRef } from './authz/types.js';

export { allowedSystemRoleScopes };

/** What the job principal checks read of a context (`Context` has all three). */
type ScopeRulesContext<U> = {
  user?: U;
  $jobPrincipal?: unknown;
  authorized?: { job?: boolean };
};

/**
 * Whether a context carries a job principal (a verified job token). Such a context has no
 * user, and the helpers below decide for no user as the anonymous principal (in `scopes` mode, from
 * the ANON role's scopes), so it must never reach them.
 */
export function carriesJobPrincipal(ctx: ScopeRulesContext<unknown>): boolean {
  return !!ctx.$jobPrincipal || !!ctx.authorized?.job;
}

/**
 * The user a helper that takes a context reads for its user rules. A context that carries a
 * job principal is refused (403): a job token is decided by its grants (`requireJobGrant`,
 * `authorize`), never by user rules and never as the anonymous principal. Any other context: its
 * user, or undefined when no one is signed in (then the user rules answer for the anonymous
 * principal, as they always have).
 */
export function userForScopeRules<U>(ctx: ScopeRulesContext<U>): U | undefined {
  if (carriesJobPrincipal(ctx)) throw error403();
  return ctx.user;
}

/**
 * The answer in `scopes` mode: `authorize()` over the principal's explicit grants, with
 * no bypass. No user is the anonymous principal (the ANON role's scopes, as `withContext` primed
 * them).
 */
function enforcedAnswer(user: PrincipalUser | null | undefined, needs: Need[]): boolean {
  const principal = user ? principalForUser(user) : anonymousPrincipal(currentAnonScopes());
  return needs.some((need) => decide(principal, need.scope, need.resource).allowed);
}

/**
 * Return true if user exists and has specified scope on the site or
 * if they are a system admin
 *
 * Otherwise returns false.
 *
 * With `api.authzEnforce.site: scopes` the answer is `authorize()` over the user's
 * grants instead, with no bypass; the shadow still records where the two differ.
 */
export function userHasSiteScope(
  user: UserWithRolesDBO | undefined,
  scope: string,
  siteId: string,
): boolean {
  const answer = legacyUserHasSiteScope(user, scope, siteId);
  if (isAuthzShadowOn(user)) {
    shadowCheck('userHasSiteScope', user, () => needForUserHasSiteScope(scope, siteId), answer);
  }
  if (authzEnforceMode('site') === 'scopes') {
    return enforcedAnswer(user, [needForUserHasSiteScope(scope, siteId)]);
  }
  return answer;
}

function legacyUserHasSiteScope(
  user: UserWithRolesDBO | undefined,
  scope: string,
  siteId: string,
): boolean {
  if (!user) return false;
  if (effectiveSystemScopes(user).includes(system.admin)) return true;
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
 * A legacy scope name in `SCOPE_ALIASES` and its `ext:` name are the same scope: the
 * scope asked for is made canonical, as the user's system and custom role scopes are.
 *
 * In `scopes` mode the answer is `authorize()` over the user's grants instead
 * (`needForUserHasScope`), with no bypass, so `ignoreSystemAdmin` has nothing to ignore; the shadow
 * still records where the two differ. The mode is the one for the resource the check asks about:
 * a site-suffixed scope or one asked with `siteName` follows `api.authzEnforce.site`, as
 * `userHasSiteScope` does, a work the `work` mode, and anything else the `general` mode.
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
  const answer = legacyUserHasScope(user, canonicalScope(scope), siteName, opts);
  if (isAuthzShadowOn(user)) {
    shadowCheck('userHasScope', user, () => needForUserHasScope(user, scope, siteName), answer);
  }
  let need: Need | undefined;
  try {
    need = needForUserHasScope(user, scope, siteName);
  } catch {
    // a bad argument (not a string): the legacy answer in bypass, refused in scopes mode
  }
  if (authzEnforceMode(need ? modeForResource(need.resource) : 'general') === 'scopes') {
    return need ? enforcedAnswer(user, [need]) : false;
  }
  return answer;
}

/** The helper mode a check on this resource follows. */
function modeForResource(resource: ResourceRef): AuthzEnforceHelper {
  if (resource.kind === 'site') return 'site';
  if (resource.kind === 'work') return 'work';
  return 'general';
}

function legacyUserHasScope(
  user: UserWithRolesDBO | null | undefined,
  scope: string,
  siteName: string | undefined,
  opts: {
    ignoreSystemAdmin?: boolean;
  },
): boolean {
  if (!user) return false;
  // System admins can do anything
  const systemScopes = effectiveSystemScopes(user);
  if (!opts.ignoreSystemAdmin && systemScopes.includes(system.admin)) return true;
  // System roles may grant app-level scopes
  if (systemScopes.includes(scope)) return true;

  // Check for required scopes via the UserRole/Role assignment
  const userRoleScopes = customRoleScopes(user);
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
 * Get a complete set of all user scopes, including system, site, and user role scopes, where
 * site scopes have been extended using the site name
 *
 * Scopes are canonical. While `SCOPE_ALIASES` lists a legacy name, the set also holds
 * it next to its `ext:` name: routes and the browser compare this flat list by string (dashboard
 * task scopes, app config navigation item scopes, `clientCheckSiteScopes`), so a check for either
 * name keeps today's answer.
 *
 * @param user
 * @returns
 */
export function getUserScopesSet(user: UserWithRolesDBO): Set<string> {
  const systemScopes = effectiveSystemScopes(user);
  const siteScopes = user.site_roles.flatMap((sr) => {
    return getSiteRoleScopes(sr.role).map((scope) => `${scope}:${sr.site.name}`);
  });
  const userRoleScopes = customRoleScopes(user);
  const set = new Set([...systemScopes, ...siteScopes, ...userRoleScopes]);
  for (const [legacy, canonical] of Object.entries(SCOPE_ALIASES)) {
    if (set.has(canonical)) set.add(legacy);
  }
  return set;
}

/**
 * Return true if user exists and has specified scope on the work or
 * if they are a system admin.
 *
 * Otherwise returns false.
 *
 * With `api.authzEnforce.work: scopes` the answer is `authorize()` over the user's
 * grants instead, with no bypass; the shadow still records where the two differ.
 */
export function userHasWorkScope(
  user: WorkScopeUser | undefined,
  scope: string,
  workId?: string | null,
): boolean {
  const answer = legacyUserHasWorkScope(user, scope, workId);
  if (isAuthzShadowOn(user)) {
    shadowCheck('userHasWorkScope', user, () => needForUserHasWorkScope(scope, workId), answer);
  }
  if (authzEnforceMode('work') === 'scopes') {
    return enforcedAnswer(user, [needForUserHasWorkScope(scope, workId)]);
  }
  return answer;
}

/**
 * The user DTO's `admin_bypass`: true while the general mode is
 * `bypass` and the user's system scopes include system:admin, so `clientHasScope` in the browser
 * passes every scope exactly when `userHasScope` on the server does.
 */
export function userAdminBypass(user: PrincipalUser | null | undefined): boolean {
  return (
    !!user &&
    authzEnforceMode('general') === 'bypass' &&
    effectiveSystemScopes(user).includes(system.admin)
  );
}

/**
 * What the browser knows about the user's scopes: the flat list `ctx.scopes` holds, the
 * DTO's `admin_bypass` and the site mode, for a loader that filters with scms-core's
 * `clientHasScope` helpers.
 */
export function scopeHolderFor(user: UserWithRolesDBO): {
  scopes: string[];
  admin_bypass: boolean;
  site_mode: AuthzEnforceMode;
} {
  return {
    scopes: Array.from(getUserScopesSet(user)),
    admin_bypass: userAdminBypass(user),
    site_mode: authzEnforceMode('site'),
  };
}

/** The kinds `userHasGlobalScope` asks about, and the helper whose mode decides each. */
export type GlobalScopeKind = 'site' | 'work' | 'job' | 'platform';
const GLOBAL_KIND_MODE: Record<GlobalScopeKind, AuthzEnforceHelper> = {
  site: 'site',
  work: 'work',
  job: 'general',
  platform: 'general',
};

function globalNeeds(scopes: string[], kind: GlobalScopeKind): Need[] {
  const resource: ResourceRef = kind === 'platform' ? { kind: 'platform' } : { kind, id: '' };
  return scopes.map((scope) => ({ scope, resource }));
}

/**
 * Whether the user holds any of `scopes` on every resource of `kind` (an `all` grant): the
 * question behind "may see every site", "skips the no-role check" and "may read any job".
 *
 * bypass: the user's system scopes (`effectiveSystemScopes`) include system:admin. scopes:
 * `authorize()` allows one of them on `{ kind, id: '' }` (an id of '' meets only an `all` grant).
 * The mode is the site helper's for sites, the work helper's for works, and the general one for
 * jobs and the platform.
 * Shadowed as 'userHasGlobalScope'.
 */
export function userHasGlobalScope(
  user: PrincipalUser | null | undefined,
  scopes: string[],
  kind: GlobalScopeKind,
): boolean {
  const answer = !!user && effectiveSystemScopes(user).includes(system.admin);
  if (isAuthzShadowOn(user)) {
    shadowCheckAny('userHasGlobalScope', user, () => globalNeeds(scopes, kind), answer);
  }
  if (authzEnforceMode(GLOBAL_KIND_MODE[kind]) === 'scopes') {
    return enforcedAnswer(user, globalNeeds(scopes, kind));
  }
  return answer;
}

type WorkScopeUser = UserDBO & {
  work_roles: { work_id: string; user_id: string; role: WorkRole }[];
};

function legacyUserHasWorkScope(
  user: WorkScopeUser | undefined,
  scope: string,
  workId?: string | null,
): boolean {
  if (!user) return false;
  if (effectiveSystemScopes(user).includes(system.admin)) return true;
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
