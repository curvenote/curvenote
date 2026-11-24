/**
 * Each scope helper call, as the `Need` the shadow gives `authorize`. The mapping
 * mirrors the helpers' own branches, so the shadow compares like with like.
 */
import type { Need, PrincipalUser } from './types.js';

const PLATFORM = { kind: 'platform' } as const;

export function needForUserHasSiteScope(scope: string, siteId: string): Need {
  return { scope, resource: { kind: 'site', id: siteId } };
}

/** The work id, or the platform when there is none. */
export function needForUserHasWorkScope(scope: string, workId?: string | null): Need {
  return workId ? { scope, resource: { kind: 'work', id: workId } } : { scope, resource: PLATFORM };
}

function siteIdForName(
  user: PrincipalUser | null | undefined,
  siteName: string,
): string | undefined {
  return (user?.site_roles ?? []).find((row) => row.site?.name === siteName)?.site_id;
}

/**
 * Mirrors userHasScope's branches. site: scope with siteName → site id from user.site_roles[].site.name
 * (id '' when the user has no role there: only an `all` grant matches ''). site: scope without
 * siteName → when the last segment is the name of a site in user.site_roles, { rawScope, that site };
 * otherwise { scope, platform }. Any other scope → { scope, platform }.
 */
export function needForUserHasScope(
  user: PrincipalUser | null | undefined,
  scope: string,
  siteName?: string,
): Need {
  if (!scope.startsWith('site:')) return { scope, resource: PLATFORM };
  if (siteName) {
    return { scope, resource: { kind: 'site', id: siteIdForName(user, siteName) ?? '' } };
  }
  const parts = scope.split(':');
  const lastSegment = parts[parts.length - 1];
  const siteId = lastSegment ? siteIdForName(user, lastSegment) : undefined;
  if (siteId === undefined) return { scope, resource: PLATFORM };
  return { scope: parts.slice(0, -1).join(':'), resource: { kind: 'site', id: siteId } };
}
