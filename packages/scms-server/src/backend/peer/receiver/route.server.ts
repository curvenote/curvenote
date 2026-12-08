import { peerRouteContext } from '../routeContext.server.js';
import { createScmsReceiver } from './receiver.server.js';
import { loadReceivingSite } from './site.server.js';

export async function answerReceiverRequest(request: Request): Promise<Response> {
  const ctx = await peerRouteContext(request);
  const site = await loadReceivingSite(ctx);
  if (!site) {
    return Response.json({ error: 'not-found' }, { status: 404 });
  }
  const receiver = createScmsReceiver(ctx, site);
  if (!receiver) {
    return Response.json({ error: 'not-configured' }, { status: 503 });
  }
  return receiver.handle(request);
}
