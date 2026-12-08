/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KnownJobTypes } from '@curvenote/scms-core';
import { SENDER_INTEGRATION, SUBMIT_PATH } from '@curvenote/scms-peer';
import {
  createReceiver,
  DEFAULT_TRANSITION_MESSAGES,
  RECEIVER_WORKFLOW,
} from '@curvenote/submission-receiver';
import { createMemoryReceiverStore } from '@curvenote/submission-receiver/memory';
import {
  createMemoryWorkflow,
  createPartners,
  PARTNER,
  SCMS,
  signedBy,
} from '../../../tests/helpers/peer';

const SERVICE_ACCOUNT = 'submissions-service-account';
const SUBMIT_URL = `${SCMS}${SUBMIT_PATH}`;

const mocks = vi.hoisted(() => ({
  answerReceiverRequest: vi.fn(),
  getConfig: vi.fn(),
  enqueueAndDispatchJob: vi.fn(),
  withContext: vi.fn(),
  withAPISecureContext: vi.fn(),
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...(actual as object), ...mocks };
});

const { action } = await import('./v1.peer.submission-receiver.submissions');

type Partners = ReturnType<typeof createPartners>;

let partners: Partners;

function submitBody() {
  return JSON.stringify({
    aRef: 'sub_1',
    version: 1,
    metadata: { work: { title: 'A paper' } },
    files: [{ name: 'paper.pdf', label: 'Main text', slot: 'manuscript', url: `${PARTNER}/f/1` }],
  });
}

function call(request: Request) {
  return action({ request, params: {} } as never);
}

async function submitAs(from: keyof Partners, key = 'key-1') {
  const headers = { 'Idempotency-Key': key };
  const request = await signedBy(partners[from], { url: SUBMIT_URL, body: submitBody(), headers });
  return call(request);
}

describe('peer submit action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    partners = createPartners(SENDER_INTEGRATION);
    const receiver = createReceiver({
      context: partners.scms,
      store: createMemoryReceiverStore(),
      workflow: createMemoryWorkflow(RECEIVER_WORKFLOW),
      messages: DEFAULT_TRANSITION_MESSAGES,
      saveFile: async () => true,
    });
    mocks.answerReceiverRequest.mockImplementation(receiver.handle);
    mocks.getConfig.mockResolvedValue({
      api: { submissionsServiceAccount: { id: SERVICE_ACCOUNT } },
    });
    mocks.enqueueAndDispatchJob.mockResolvedValue({});
  });

  it('a submission with no token is 401 missing-token and queues nothing', async () => {
    const request = new Request(SUBMIT_URL, { method: 'POST', body: submitBody() });
    const response = await call(request);
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: 'missing-token' });
    expect(mocks.enqueueAndDispatchJob).not.toHaveBeenCalled();
  });

  it('a submission signed by an origin that is not a partner is 401 not-trusted, read without a session', async () => {
    const response = await submitAs('stranger');
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: 'not-trusted' });
    expect(mocks.enqueueAndDispatchJob).not.toHaveBeenCalled();
    expect(mocks.withContext).not.toHaveBeenCalled();
    expect(mocks.withAPISecureContext).not.toHaveBeenCalled();
  });

  it("the same key twice is 202 with the same bId, and each queues a fetch of that bId's files", async () => {
    const first = await submitAs('partner');
    const second = await submitAs('partner');
    const firstBody = await first.json();
    const secondBody = await second.json();
    expect([first.status, second.status]).toEqual([202, 202]);
    expect(secondBody.bId).toBe(firstBody.bId);
    expect(mocks.enqueueAndDispatchJob).toHaveBeenCalledTimes(2);
    expect(mocks.enqueueAndDispatchJob).toHaveBeenLastCalledWith(
      expect.objectContaining({
        job_type: KnownJobTypes.PEER_FETCH_FILES,
        payload: { b_id: firstBody.bId },
        invoked_by_id: SERVICE_ACCOUNT,
      }),
    );
  });

  it('a submission without an idempotency key is refused and queues nothing', async () => {
    const request = await signedBy(partners.partner, { url: SUBMIT_URL, body: submitBody() });
    const response = await call(request);
    expect(response.status).toBe(400);
    expect(mocks.enqueueAndDispatchJob).not.toHaveBeenCalled();
  });

  it("a fetch that can't be queued fails the request, so the partner's retry queues it again", async () => {
    mocks.enqueueAndDispatchJob.mockRejectedValueOnce(new Error('queue down'));
    await expect(submitAs('partner')).rejects.toThrow('queue down');
    const retry = await submitAs('partner');
    expect(retry.status).toBe(202);
    expect(mocks.enqueueAndDispatchJob).toHaveBeenCalledTimes(2);
  });

  it('a 404 from a SCMS with no receiving site queues nothing', async () => {
    mocks.answerReceiverRequest.mockResolvedValue(Response.json({}, { status: 404 }));
    const response = await submitAs('partner');
    expect(response.status).toBe(404);
    expect(mocks.enqueueAndDispatchJob).not.toHaveBeenCalled();
  });
});
