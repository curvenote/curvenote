/**
 * Scope checks a route makes itself after a signed-in gate: each is an existing scope
 * helper plus a throw, so it carries the same system admin bypass and the same authz shadow.
 */
import { redirect } from 'react-router';
import { error401, error403, error404 } from '@curvenote/scms-core/server';
import type { UserWithRolesDBO } from './db.types.js';
import { userHasScopes, userHasSiteScope, userHasWorkScope } from './scopes.helpers.server.js';

/** How a refusal is answered: a status (403 by default), or a redirect. */
type Deny = { deny?: 401 | 403 | 404; redirectTo?: string };

/** `job:create:<type lower-case, '_' → '-'>`; `CLI_CHECK` → `job:create:cli-check`. */
export function jobCreateScope(jobType: string): string {
  return `job:create:${jobType.toLowerCase().replace(/_/g, '-')}`;
}

function refuse(opts: Deny | undefined): never {
  if (opts?.redirectTo) throw redirect(opts.redirectTo);
  const status = opts?.deny ?? 403;
  if (status === 401) throw error401();
  if (status === 404) throw error404();
  throw error403();
}

/**
 * Throws `error403()` (or the deny status, or a redirect) unless the user holds every scope
 * (`userHasScopes`, with `opts.siteName` for raw site scopes). No user is a 401.
 */
export function requireScopes(
  user: UserWithRolesDBO | null | undefined,
  scopes: string[],
  opts?: Deny & { siteName?: string },
): void {
  if (!user) throw error401();
  if (!userHasScopes(user, scopes, opts?.siteName)) refuse(opts);
}

/** As `requireScopes`, for one scope on the site with this id (`userHasSiteScope`). */
export function requireSiteScope(
  user: UserWithRolesDBO | null | undefined,
  scope: string,
  siteId: string,
  opts?: Deny,
): void {
  if (!user) throw error401();
  if (!userHasSiteScope(user, scope, siteId)) refuse(opts);
}

/** As `requireScopes`, for one scope on the work with this id (`userHasWorkScope`); no id is refused. */
export function requireWorkScope(
  user: Parameters<typeof userHasWorkScope>[0] | null | undefined,
  scope: string,
  workId: string | null | undefined,
  opts?: Deny,
): void {
  if (!user) throw error401();
  if (!userHasWorkScope(user, scope, workId)) refuse(opts);
}
