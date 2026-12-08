/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RECEIVER_INTEGRATION, WEBHOOK_PATH, type StatusMessage } from '@curvenote/scms-peer';
import {
  createSender,
  DEFAULT_MESSAGE_ACTIONS,
  SENDER_WORKFLOW,
  type SenderStore,
} from '@curvenote/submission-sender';
import { createMemorySenderStore } from '@curvenote/submission-sender/memory';
import {
  createMemoryWorkflow,
  createPartners,
  PARTNER,
  SCMS,
  signedBy,
} from '../../../tests/helpers/peer';

const WEBHOOK_URL = `${SCMS}${WEBHOOK_PATH}`;

const mocks = vi.hoisted(() => ({
  peerRouteContext: vi.fn(),
  getPeerContext: vi.fn(),
  loadSendingSite: vi.fn(),
  createScmsSender: vi.fn(),
  withContext: vi.fn(),
  withAPISecureContext: vi.fn(),
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...(actual as object), ...mocks };
});

const { action } = await import('./v1.peer.submission-sender.webhook');

type Partners = ReturnType<typeof createPartners>;

let partners: Partners;
let store: SenderStore;
let transitions: string[];

function message(over: Partial<StatusMessage> = {}): StatusMessage {
  return {
    id: 'msg_1',
    type: 'received',
    seq: 1,
    sentAt: '2026-11-24T10:00:00.000Z',
    aRef: 'sub_1',
    bId: 'b_1',
    version: 1,
    data: {},
    ...over,
  };
}

async function deliver(value: StatusMessage, from: keyof Partners = 'partner') {
  const request = await signedBy(partners[from], { url: WEBHOOK_URL, body: JSON.stringify(value) });
  return action({ request, params: {} } as never);
}

describe('peer webhook action', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    partners = createPartners(RECEIVER_INTEGRATION);
    store = createMemorySenderStore();
    transitions = [];
    await store.save({
      aRef: 'sub_1',
      bId: 'b_1',
      currentVersion: 1,
      lastAppliedSeq: { 1: 0 },
      notes: [],
    });
    const workflow = createMemoryWorkflow(SENDER_WORKFLOW);
    await workflow.start('sub_1');
    mocks.peerRouteContext.mockImplementation(async (request: Request) => ({
      request,
      $config: {},
    }));
    mocks.getPeerContext.mockReturnValue(partners.scms);
    mocks.loadSendingSite.mockImplementation(async (_ctx: unknown, aRef: string) => {
      if (aRef !== 'sub_1') {
        return null;
      }
      return { site: { siteName: 'test-site' }, workflow: SENDER_WORKFLOW };
    });
    mocks.createScmsSender.mockImplementation(() =>
      createSender({
        context: partners.scms,
        receiverOrigin: PARTNER,
        store,
        workflow: {
          ...workflow,
          transition: async (ref, name, context) => {
            transitions.push(name);
            return workflow.transition(ref, name, context);
          },
        },
        actions: DEFAULT_MESSAGE_ACTIONS,
      }),
    );
  });

  it('a message for version 3 when version 1 was sent is 200, applies nothing and saves a flagged note', async () => {
    const response = await deliver(message({ version: 3 }));
    const stored = await store.find('sub_1');
    expect(response.status).toBe(200);
    expect(transitions).toEqual([]);
    expect(stored?.notes).toEqual([
      expect.objectContaining({
        version: 3,
        text: 'Message for version 3, which was never sent',
        flagged: true,
      }),
    ]);
    expect(mocks.loadSendingSite).toHaveBeenCalledWith(expect.anything(), 'sub_1');
  });

  it('a repeated message id is 200 both times and applied once', async () => {
    const first = await deliver(message());
    const second = await deliver(message());
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(transitions).toHaveLength(1);
  });

  it('a message with no token is 401 missing-token, read without a session', async () => {
    const body = JSON.stringify(message());
    const response = await action({
      request: new Request(WEBHOOK_URL, { method: 'POST', body }),
      params: {},
    } as never);
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: 'missing-token' });
    expect(mocks.withContext).not.toHaveBeenCalled();
    expect(mocks.withAPISecureContext).not.toHaveBeenCalled();
  });

  it('a stranger gets 401 not-trusted whether or not the submission exists', async () => {
    const known = await deliver(message(), 'stranger');
    const unknown = await deliver(message({ aRef: 'sub_nope' }), 'stranger');
    expect([known.status, unknown.status]).toEqual([401, 401]);
    await expect(known.json()).resolves.toEqual({ error: 'not-trusted' });
    await expect(unknown.json()).resolves.toEqual({ error: 'not-trusted' });
    expect(transitions).toEqual([]);
  });

  it('the partner gets 404 unknown-submission for a submission this SCMS never sent', async () => {
    const response = await deliver(message({ aRef: 'sub_nope' }));
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: 'unknown-submission' });
    expect(mocks.createScmsSender).not.toHaveBeenCalled();
  });

  it('without signing keys the answer is 503 not-configured', async () => {
    mocks.getPeerContext.mockReturnValue(null);
    const response = await deliver(message());
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ error: 'not-configured' });
  });
});
