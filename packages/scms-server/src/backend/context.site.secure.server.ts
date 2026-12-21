import { error401, error404, httpError } from '@curvenote/scms-core/server';
import { isSafeRouteParam } from '../utils.server.js';
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { withContext } from './context.server.js';
import { dbGetSite } from './loaders/sites/get.server.js';
import * as access from './loaders/sites/access/index.js';
import { SiteContext } from './context.site.server.js';
import { isInactiveAccount } from './inactiveAccount.server.js';

/**
 * @deprecated Usage of this function should be replaced by new app/api specific site contexts
 *
 * withSecureSiteContext should *probably* be used on all public API endpoints beginning with /v1/sites/{name}
 *
 * It calls the underlying withContext, to follow the same auth flow as the rest of the api.
 *
 * Any tokens provided in the Authorization header will have been tested as handshake or curvenote
 * tokens and may have been verified as valid.
 *
 * This function will verify the site token, and if it is invalid it will check for a curvenote token
 * and verify access via scopes.
 *
 * With `{ privateNotFound: true }`, a read of a private site that the caller may not make answers
 * 404 instead of 401, so the answer doesn't confirm the site exists.
 *
 * @param args
 * @param opts
 * @returns
 */
export async function withSecureSiteContext<T extends LoaderFunctionArgs | ActionFunctionArgs>(
  args: T,
  opts: { privateNotFound?: boolean } = {},
): Promise<SiteContext> {
  const ctx = await withContext(args);

  // A disabled, pending or not-yet-approved user - treat as authentication failure
  if (ctx.user && isInactiveAccount(ctx.user)) throw error401();

  const { siteName } = args.params;
  if (!siteName) throw httpError(400, 'Missing site name');
  if (!isSafeRouteParam(siteName)) throw httpError(404, 'Site not found');
  const site = await dbGetSite(siteName);
  if (!site || !site.metadata) throw httpError(404, 'Site not found');
  const siteCtx = new SiteContext(ctx, site);

  if (['HEAD', 'GET', 'OPTIONS'].includes(args.request.method)) {
    try {
      await access.read(siteCtx);
    } catch (error) {
      const refused = error instanceof Response && [401, 403].includes(error.status);
      if (opts.privateNotFound && site.private && refused) throw error404('Site not found');
      throw error;
    }
  } else {
    await access.submit(siteCtx);
  }

  return siteCtx;
}
