import { error405 } from '@curvenote/scms-core';
import {
  authorizeRequest,
  RECEIVER_INTEGRATION,
  refusalForCaller,
  type PeerContext,
} from '@curvenote/scms-peer';
import {
  createScmsSender,
  getPeerContext,
  loadSendingSite,
  peerRouteContext,
  type Context,
} from '@curvenote/scms-server';
import type { Route } from './+types/v1.peer.submission-sender.webhook';

export function loader() {
  throw error405();
}

async function aRefOf(request: Request): Promise<string | null> {
  const body: unknown = await request
    .clone()
    .json()
    .catch(() => null);
  if (body && typeof body === 'object' && 'aRef' in body && typeof body.aRef === 'string') {
    return body.aRef;
  }
  return null;
}

async function senderFor(ctx: Context, request: Request) {
  const aRef = await aRefOf(request);
  if (!aRef) {
    return null;
  }
  const sending = await loadSendingSite(ctx, aRef);
  if (!sending) {
    return null;
  }
  return createScmsSender(ctx, sending.site, sending.workflow);
}

async function answerUnknown(request: Request, context: PeerContext): Promise<Response> {
  const auth = await authorizeRequest(request, { context, integration: RECEIVER_INTEGRATION });
  if (!auth.ok) {
    const refusal = refusalForCaller(auth);
    return Response.json({ error: refusal.reason }, { status: refusal.status });
  }
  return Response.json({ error: 'unknown-submission' }, { status: 404 });
}

export async function action({ request }: Route.ActionArgs) {
  const ctx = await peerRouteContext(request);
  const context = getPeerContext(ctx.$config);
  if (!context) {
    return Response.json({ error: 'not-configured' }, { status: 503 });
  }
  const sender = await senderFor(ctx, request);
  if (!sender) {
    return answerUnknown(request, context);
  }
  return sender.handle(request);
}
