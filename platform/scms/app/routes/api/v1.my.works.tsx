import type { Route } from './+types/v1.my.works';
import { work } from '@curvenote/scms-core';
import { withAPISecureContext, my, requireScopes } from '@curvenote/scms-server';

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAPISecureContext(args);
  // Every role that reaches this route holds work:list
  if (!ctx.authorized.handshake) requireScopes(ctx.user, [work.list]);
  const url = new URL(args.request.url);
  const key = url.searchParams.get('key');
  const doi = url.searchParams.get('doi');
  const where = key ? { key } : doi ? { doi } : {};
  const dto = await my.works.list(ctx, where);
  return Response.json(dto);
}
