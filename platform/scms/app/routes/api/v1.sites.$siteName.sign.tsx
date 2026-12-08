import type { Route } from './+types/v1.sites.$siteName.sign';
import { z } from 'zod';
import { error404, error405 } from '@curvenote/scms-core';
import {
  validate,
  withSecureSiteContext,
  getSignedCDNQuery,
  ensureJsonBodyFromMethod,
  sites,
} from '@curvenote/scms-server';

const CreateSignedUrlPostBodySchema = z.object({
  baseUrl: z.string().url('baseUrl must be a valid url'),
});

export async function loader() {
  throw error405();
}

/**
 * A secured private site can request a signed URL for a CDN query scoped to the baseUrl provided,
 * when that is a folder under the cdn_key of a work version the caller may read on this site: never the CDN root, another site's key, or a host that only contains a CDN's name.
 */
export async function action(args: Route.ActionArgs) {
  const ctx = await withSecureSiteContext(args);
  if (args.request.method !== 'POST') return error405();
  if (!ctx.site.private) throw error404();

  const body = await ensureJsonBodyFromMethod(args.request, ['POST'], { config: ctx.$config });
  const { baseUrl } = validate(CreateSignedUrlPostBodySchema, body);

  const prefix = await sites.assertSignablePrefixForSite(ctx, baseUrl);

  return getSignedCDNQuery(ctx, prefix); // returns plain text, as before
}
