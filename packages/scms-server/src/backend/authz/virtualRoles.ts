/**
 * The site's virtual roles as grants.
 *
 * `addPublicSiteRoles` (`context.site.server.ts`) pushes a PUBLIC row (non-private site) and an
 * UNRESTRICTED row (non-restricted site) onto a signed-in user's `site_roles`. Paths that never call
 * it (`withSecureSiteContext`), and anonymous requests, which have no user object to push onto, get
 * the same grants here, so the shadow decides a public read the way the code answers it.
 */
import { SiteRole } from '@curvenote/scms-db';
import { getSiteRoleScopes } from '../roles.server.js';
import type { Grant } from './types.js';

/**
 * PUBLIC scopes on the site when !private. For a user principal also UNRESTRICTED scopes when
 * !restricted (what addPublicSiteRoles pushes). For an anonymous principal PUBLIC only.
 * via: 'virtual_site_role'.
 */
export function virtualSiteRoleGrants(
  site: { id: string; private: boolean; restricted: boolean },
  principal: 'anonymous' | 'user',
): Grant[] {
  const roles: SiteRole[] = [];
  if (!site.private) roles.push(SiteRole.PUBLIC);
  if (principal === 'user' && !site.restricted) roles.push(SiteRole.UNRESTRICTED);
  return roles.flatMap((role) =>
    getSiteRoleScopes(role).map((scope): Grant => ({
      scope,
      resource: { kind: 'site', id: site.id },
      via: 'virtual_site_role',
    })),
  );
}
