import {
  authorizeRequest,
  parseStatusMessage,
  RECEIVER_INTEGRATION,
  refusalForCaller,
  type StatusMessage,
} from '@curvenote/scms-peer';
import { applyInOrder, askStatus, hasGap } from './catch-up.js';
import { json } from './json.js';
import type { SenderDeps } from './sender.js';

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function handleWebhook(request: Request, deps: SenderDeps): Promise<Response> {
  const { context, store } = deps;
  const auth = await authorizeRequest(request, { context, integration: RECEIVER_INTEGRATION });
  if (!auth.ok) {
    const refusal = refusalForCaller(auth);
    return json({ error: refusal.reason }, refusal.status);
  }
  if (auth.peer.origin !== deps.receiverOrigin) {
    return json({ error: 'wrong-peer' }, 403);
  }
  const parsed = parseStatusMessage(parseJson(auth.body));
  if (!parsed.ok) {
    return json({ issues: parsed.issues }, 400);
  }
  const message = parsed.value;
  const submission = await store.find(message.aRef);
  if (!submission) {
    return json({ error: 'unknown-submission' }, 404);
  }
  const fresh = await store.recordMessage(message);
  if (!fresh) {
    return json({ id: message.id }, 200);
  }
  let history: StatusMessage[] = [];
  if (hasGap(submission, message)) {
    const answered = await askStatus(deps, { aRef: message.aRef, version: message.version });
    history = answered ?? [];
  }
  await applyInOrder(deps, message.aRef, { history, incoming: message });
  return json({ id: message.id }, 200);
}
