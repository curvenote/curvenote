import type { SiteContext } from '../../../context.site.server.js';
import { userHasScope } from '../../../scopes.helpers.server.js';
import { isAuthzShadowOn, shadowCheck } from '../../../authz/shadow.server.js';
import { virtualSiteRoleGrants } from '../../../authz/virtualRoles.js';
import type { Need } from '../../../authz/types.js';
import { httpError, scopes } from '@curvenote/scms-core/server';

/**
 * @deprecated This access check is implicit in the new site context functions
 */
export default async function (ctx: SiteContext) {
  // public sites always allow read access
  if (!ctx.site.private) {
    if (isAuthzShadowOn(ctx.user, ctx.request)) {
      // The shadow decides the same read from the site's virtual PUBLIC role (and, for a signed-in
      // user, UNRESTRICTED): withSecureSiteContext never pushes them onto the user. With
      // no user, the request withContext noted keeps the shadow's state (`opts.request`).
      shadowCheck(
        'access.read',
        ctx.user ?? null,
        (): Need => ({ scope: scopes.site.read, resource: { kind: 'site', id: ctx.site.id } }),
        true,
        {
          extra: () => virtualSiteRoleGrants(ctx.site, ctx.user ? 'user' : 'anonymous'),
          request: ctx.request,
        },
      );
    }
    return true;
  } // otherwise site.private

  // Access can be via the site read scope. A migration gives site:read to every role row that
  // held site:submissions:read.
  if (userHasScope(ctx.user, scopes.site.read, ctx.site.name)) {
    return true;
  }

  // TODO: do we need to check for a session token, for then this is accessed from the admin app?
  // TODO also we don't want a redirect to login on unrelated cookie expiry, if there's a cookie

  // otherwise we need a valid site token
  const authString = ctx.request.headers.get('Authorization');
  if (!authString) throw httpError(401, 'No site token provided');
  const token = authString.split('Bearer ')[1];
  try {
    await ctx.verifySiteToken(token);
  } catch (e: any) {
    console.error('Error verifying site token', e);
    throw e;
  }
  return true;
}
