import {
  createSignedRequest,
  parseStatusReply,
  RECEIVER_INTEGRATION,
  STATUS_PATH,
  trySend,
  type StatusMessage,
  type StatusQuery,
} from '@curvenote/scms-peer';
import { applySafely, lastApplied } from './apply.js';
import type { SenderDeps } from './sender.js';
import type { SentSubmission } from './store.js';

type Arrived = { history: StatusMessage[]; incoming: StatusMessage | null };

export function hasGap(submission: SentSubmission, message: StatusMessage): boolean {
  const { version, seq } = message;
  return version === submission.currentVersion && seq > lastApplied(submission, version) + 1;
}

export async function askStatus(
  deps: SenderDeps,
  query: StatusQuery,
): Promise<StatusMessage[] | null> {
  const { context, receiverOrigin } = deps;
  const peer = await context.peers.find(receiverOrigin, RECEIVER_INTEGRATION);
  if (peer?.status !== 'ACTIVE') {
    return null;
  }
  const url = `${receiverOrigin}${STATUS_PATH}`;
  const body = JSON.stringify(query);
  const request = await createSignedRequest(url, body, { context, audience: receiverOrigin });
  const response = await trySend(context.transport, request);
  if (!response?.ok) {
    return null;
  }
  const json: unknown = await response.json().catch(() => null);
  const parsed = parseStatusReply(json);
  if (!parsed.ok) {
    return null;
  }
  return parsed.value.messages;
}

function inOrder(submission: SentSubmission, { history, incoming }: Arrived): StatusMessage[] {
  const { aRef, currentVersion } = submission;
  const after = lastApplied(submission, currentVersion);
  const missed = history.filter(
    (message) =>
      message.aRef === aRef &&
      message.version === currentVersion &&
      message.seq > after &&
      message.seq !== incoming?.seq,
  );
  if (incoming) {
    missed.push(incoming);
  }
  return missed.sort((first, second) => first.seq - second.seq);
}

async function seenBefore(
  deps: SenderDeps,
  message: StatusMessage,
  incoming: StatusMessage | null,
): Promise<boolean> {
  if (message.id === incoming?.id) {
    return false;
  }
  const fresh = await deps.store.recordMessage(message);
  return !fresh;
}

export async function applyInOrder(
  deps: SenderDeps,
  aRef: string,
  arrived: Arrived,
): Promise<void> {
  const submission = await deps.store.find(aRef);
  if (!submission) {
    return;
  }
  let current = submission;
  for (const message of inOrder(submission, arrived)) {
    const seen = await seenBefore(deps, message, arrived.incoming);
    const next = await applySafely(deps, current, message);
    const advanced = lastApplied(next, message.version) === message.seq;
    if (advanced || !seen) {
      current = next;
    }
  }
  await deps.store.save(current);
}

export async function sync(deps: SenderDeps, aRef: string): Promise<void> {
  const submission = await deps.store.find(aRef);
  if (!submission) {
    return;
  }
  const history = await askStatus(deps, { aRef, version: submission.currentVersion });
  if (!history) {
    return;
  }
  await applyInOrder(deps, aRef, { history, incoming: null });
}
