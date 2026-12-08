/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SENDER_INTEGRATION, STATUS_PATH, type MessageType } from '@curvenote/scms-peer';
import {
  createReceiver,
  DEFAULT_TRANSITION_MESSAGES,
  RECEIVER_WORKFLOW,
  type ReceiverStore,
} from '@curvenote/submission-receiver';
import { createMemoryReceiverStore } from '@curvenote/submission-receiver/memory';
import {
  createMemoryWorkflow,
  createPartners,
  PARTNER,
  SCMS,
  signedBy,
} from '../../../tests/helpers/peer';

const STATUS_URL = `${SCMS}${STATUS_PATH}`;

const mocks = vi.hoisted(() => ({ answerReceiverRequest: vi.fn() }));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...(actual as object), ...mocks };
});

const { action } = await import('./v1.peer.submission-receiver.status');

let partners: ReturnType<typeof createPartners>;
let store: ReceiverStore;

async function received() {
  const head = { bId: 'b_1', aRef: 'sub_1', peerOrigin: PARTNER };
  const version = {
    version: 1,
    idempotencyKey: 'key-1',
    bodyHash: 'hash',
    metadata: {},
    files: [],
    filesState: 'fetched' as const,
  };
  await store.addVersion(head, version);
}

async function sent(type: MessageType) {
  const message = { id: `msg_${type}`, type, sentAt: '2026-11-24T10:00:00.000Z' };
  const about = { aRef: 'sub_1', bId: 'b_1', version: 1, data: {} };
  await store.enqueue({ ...message, ...about }, { peerOrigin: PARTNER, dueAt: 0 });
}

async function ask(query: Record<string, unknown>) {
  const body = JSON.stringify(query);
  const request = await signedBy(partners.partner, { url: STATUS_URL, body });
  return action({ request, params: {} } as never);
}

describe('peer status action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    partners = createPartners(SENDER_INTEGRATION);
    store = createMemoryReceiverStore();
    const receiver = createReceiver({
      context: partners.scms,
      store,
      workflow: createMemoryWorkflow(RECEIVER_WORKFLOW),
      messages: DEFAULT_TRANSITION_MESSAGES,
      saveFile: async () => true,
    });
    mocks.answerReceiverRequest.mockImplementation(receiver.handle);
  });

  it('answers every message for the submission and version, in seq order', async () => {
    await received();
    await sent('received');
    await sent('in_screening');
    await sent('accepted');
    const response = await ask({ aRef: 'sub_1', version: 1 });
    const reply: { messages: { type: string; seq: number }[] } = await response.json();
    expect(response.status).toBe(200);
    expect(reply.messages.map(({ type, seq }) => [type, seq])).toEqual([
      ['received', 1],
      ['in_screening', 2],
      ['accepted', 3],
    ]);
  });

  it('a question from an origin that is not a partner is 401 not-trusted', async () => {
    await received();
    const body = JSON.stringify({ aRef: 'sub_1', version: 1 });
    const request = await signedBy(partners.stranger, { url: STATUS_URL, body });
    const response = await action({ request, params: {} } as never);
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: 'not-trusted' });
  });
});
