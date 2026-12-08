import {
  createSignedRequest,
  retryDelay,
  SENDER_INTEGRATION,
  trySend,
  WEBHOOK_PATH,
  type MessageType,
} from '@curvenote/scms-peer';
import type { ReceiverDeps } from './receiver.js';
import type { OutboxMessage, ReceivedSubmission } from './store.js';

type OutgoingStatus = {
  submission: ReceivedSubmission;
  version: number;
  type: MessageType;
  data: Record<string, unknown>;
};

async function delivered(deps: ReceiverDeps, entry: OutboxMessage): Promise<boolean> {
  const { context } = deps;
  const body = JSON.stringify(entry.message);
  const url = `${entry.peerOrigin}${WEBHOOK_PATH}`;
  const request = await createSignedRequest(url, body, { context, audience: entry.peerOrigin });
  const response = await trySend(context.transport, request);
  return response?.ok === true;
}

function afterFailure(entry: OutboxMessage, now: number): OutboxMessage {
  const attempts = entry.attempts + 1;
  const delay = retryDelay(attempts);
  if (delay === null) {
    return { ...entry, attempts, state: 'failed' };
  }
  return { ...entry, attempts, state: 'pending', dueAt: now + delay };
}

async function attempt(deps: ReceiverDeps, entry: OutboxMessage): Promise<OutboxMessage> {
  const peer = await deps.context.peers.find(entry.peerOrigin, SENDER_INTEGRATION);
  if (peer?.status !== 'ACTIVE') {
    return { ...entry, state: 'pending' };
  }
  const ok = await delivered(deps, entry);
  if (ok) {
    return { ...entry, state: 'sent' };
  }
  return afterFailure(entry, deps.context.clock.now());
}

export async function flush(deps: ReceiverDeps): Promise<void> {
  const due = await deps.store.claimDue(deps.context.clock.now());
  for (const entry of due) {
    const next = await attempt(deps, entry);
    await deps.store.updateEntry(next);
  }
}

export async function enqueueStatus(deps: ReceiverDeps, status: OutgoingStatus): Promise<void> {
  const { submission, version, type, data } = status;
  const now = deps.context.clock.now();
  const message = {
    id: deps.context.newId('msg'),
    type,
    sentAt: new Date(now).toISOString(),
    aRef: submission.aRef,
    bId: submission.bId,
    version,
    data,
  };
  await deps.store.enqueue(message, { peerOrigin: submission.peerOrigin, dueAt: now });
}
