import {
  authorizeRequest,
  parseStatusQuery,
  refusalForCaller,
  SENDER_INTEGRATION,
  type StatusReply,
} from '@curvenote/scms-peer';
import { json, parseJson } from './json.js';
import type { ReceiverDeps } from './receiver.js';

export async function handleStatus(request: Request, deps: ReceiverDeps): Promise<Response> {
  const { context, store } = deps;
  const auth = await authorizeRequest(request, { context, integration: SENDER_INTEGRATION });
  if (!auth.ok) {
    const refusal = refusalForCaller(auth);
    return json({ error: refusal.reason }, refusal.status);
  }
  const parsed = parseStatusQuery(parseJson(auth.body));
  if (!parsed.ok) {
    return json({ issues: parsed.issues }, 400);
  }
  const { aRef, version } = parsed.value;
  const submission = await store.findByARef(auth.peer.origin, aRef);
  if (!submission) {
    return json({ error: 'unknown-submission' }, 404);
  }
  if (!submission.versions.some((item) => item.version === version)) {
    return json({ error: 'unknown-version' }, 404);
  }
  const messages = await store.messagesFor(submission.bId, version);
  const reply: StatusReply = { messages };
  return json(reply, 200);
}
