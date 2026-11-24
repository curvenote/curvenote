import type { Route } from './+types/v1.my.works.$workId';
import { httpError, work } from '@curvenote/scms-core';
import { withAPISecureContext, works, requireWorkScope } from '@curvenote/scms-server';

/**
 * This should be deprecated in favor of `/v1/works/$workId`
 *
 * I should be able to access my works through that endpoint.
 * The links from `/v1/my/works` already point there.
 */
export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAPISecureContext(args);
  const { workId } = args.params;
  if (!workId) return httpError(400, 'Missing workId');
  // Every work role holds work:read, and works.get returns the work only to a member
  if (!ctx.authorized.handshake) requireWorkScope(ctx.user, work.id.read, workId, { deny: 404 });
  const dto = await works.get(ctx, workId);
  return Response.json(dto);
}
