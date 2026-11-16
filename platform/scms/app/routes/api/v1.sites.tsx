import type { Route } from './+types/v1.sites';
import type { Prisma } from '@curvenote/scms-db';
import { withContext, sites, verifyPrivateSiteHostnameToken } from '@curvenote/scms-server';
import {
  PRIVATE_CACHE_OPTIONS,
  SEMI_STATIC_BURST_PROTECTION,
  vercelCacheHeaders,
} from '../../lib/vercel-cache';

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withContext(args);
  const url = new URL(args.request.url);
  const hostnameParam = url.searchParams.get('hostname');

  let where: Prisma.SiteWhereInput = {};
  if (hostnameParam) {
    const hostname = decodeURIComponent(hostnameParam);
    // This will likely return a length-1 list
    where = {
      ...where,
      domains: { some: { hostname } },
    };
    // Use the listing function that includes additional landing content query
    const dto = await sites.listSitesWithContent(ctx, where);
    // A private site is returned only to a caller with a private-site token for this hostname,
    // which is how the site's theme looks it up.
    const token = args.request.headers.get('Authorization')?.split('Bearer ')[1];
    const canSeePrivate = !!token && verifyPrivateSiteHostnameToken(ctx, token, hostname);
    const items = canSeePrivate ? dto.items : dto.items.filter((site) => !site.private);
    // The answer for a private site's hostname depends on the caller, so the CDN must not cache it.
    const headers = vercelCacheHeaders(
      dto.items.some((site) => site.private) ? PRIVATE_CACHE_OPTIONS : SEMI_STATIC_BURST_PROTECTION,
    );
    return Response.json({ ...dto, items }, { headers });
  }
  where = {
    ...where,
    private: false,
  };
  const dto = await sites.list(ctx, where);

  // Apply burst protection headers
  // We are applying accros the board here but could target
  // - user agent: 'Curvenote Journal Theme v1'
  // - client name header: 'Curvenote Javascript Client`
  // - others...
  // All differently, right now all clients are treated the same.
  const headers = vercelCacheHeaders(SEMI_STATIC_BURST_PROTECTION);
  return Response.json(dto, { headers });
}
