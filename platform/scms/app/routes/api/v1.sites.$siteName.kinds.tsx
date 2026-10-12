import type { Route } from './+types/v1.sites.$siteName.kinds';
import { withSecureSiteContext, sites } from '@curvenote/scms-server';
import { publicSiteCors } from 'app/lib/cors';

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withSecureSiteContext(args);
  return publicSiteCors(ctx.site, args.request, async () => {
    const dto = await sites.kinds.list(ctx);
    return Response.json(dto);
  });
}
