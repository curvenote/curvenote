/* eslint-disable import/no-extraneous-dependencies */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  CronEndpointScopes,
  verifyCronRequest,
  type JobQueueDeliveryMetadata,
  type JobQueueMessage,
} from '@curvenote/scms-server';
import { legacy, machine, testConfig } from '@curvenote/scms-server/testing';

const { consumeJobQueueMessage, drainOneJob } = vi.hoisted(() => ({
  consumeJobQueueMessage: vi.fn(),
  drainOneJob: vi.fn(async (consume: typeof consumeJobQueueMessage) => {
    await consume(
      { job_id: 'job-1', job_type: 'LOOPBACK', handshake: 'token' },
      { deliveryCount: 1, messageId: 'msg-1' },
    );
  }),
}));

const { isJobQueueDrainPaused } = vi.hoisted(() => ({
  isJobQueueDrainPaused: vi.fn(async () => false),
}));

const state = vi.hoisted(() => ({ config: undefined as unknown }));

vi.mock('../../../lib/job-queue-consumer.server', () => ({
  consumeJobQueueMessage,
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<Record<string, any>>();
  return {
    ...actual,
    drainOneJob,
    isJobQueueDrainPaused,
    getConfig: vi.fn(async () => state.config),
    verifyCronRequest: vi.fn(actual.verifyCronRequest),
  };
});

vi.mock('@vercel/functions', () => ({
  waitUntil: (promise: Promise<unknown>) => promise,
}));

const { action } = await import('./route');

function createRequest(auth?: string): Request {
  return new Request('http://localhost/v1/jobs/push-to-drain', {
    method: 'POST',
    headers: auth ? { Authorization: auth } : {},
    body: '{}',
  });
}

describe('push-to-drain action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.config = { api: { queueConsumerSecret: 'test-secret' } };
    isJobQueueDrainPaused.mockResolvedValue(false);
    drainOneJob.mockImplementation(async (consume) => {
      await consume(
        { job_id: 'job-1', job_type: 'LOOPBACK', handshake: 'token' } satisfies JobQueueMessage,
        { deliveryCount: 1, messageId: 'msg-1' } satisfies JobQueueDeliveryMetadata,
      );
    });
  });

  it('returns 202 and drains one job when authorized', async () => {
    const response = await action({ request: createRequest('Bearer test-secret') } as never);

    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toEqual({ status: 'accepted' });
    expect(drainOneJob).toHaveBeenCalledWith(consumeJobQueueMessage);
  });

  it('returns 202 without draining when the queue is paused', async () => {
    isJobQueueDrainPaused.mockResolvedValue(true);

    const response = await action({ request: createRequest('Bearer test-secret') } as never);

    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toEqual({ status: 'accepted', paused: true });
    expect(drainOneJob).not.toHaveBeenCalled();
  });

  it('returns 401 when Authorization is missing or wrong', async () => {
    const missing = await action({ request: createRequest() } as never);
    expect(missing.status).toBe(401);

    const wrong = await action({ request: createRequest('Bearer wrong') } as never);
    expect(wrong.status).toBe(401);
    expect(drainOneJob).not.toHaveBeenCalled();
  });
});

/** push-to-drain verifies with verifyCronRequest, and still takes the queue consumer secret. */
describe('push-to-drain action and verifyCronRequest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.config = testConfig({ api: { queueConsumerSecret: 'test-secret' } });
    isJobQueueDrainPaused.mockResolvedValue(false);
  });

  it('calls verifyCronRequest with its own scope', async () => {
    const auth = `Bearer ${await machine.cronToken({ method: 'POST', path: '/v1/jobs/push-to-drain' })}`;
    const response = await action({ request: createRequest(auth) } as never);
    expect(verifyCronRequest).toHaveBeenCalledWith(
      auth,
      state.config,
      CronEndpointScopes.JOB_QUEUE_DRAIN,
    );
    expect(response.status).toBe(202);
    expect(drainOneJob).toHaveBeenCalledOnce();
  });

  it('accepts a legacy scoped handshake for its own scope (today)', async () => {
    const auth = `Bearer ${legacy.cronToken(CronEndpointScopes.JOB_QUEUE_DRAIN)}`;
    const response = await action({ request: createRequest(auth) } as never);
    expect(response.status).toBe(202);
  });

  it('answers 401 when it throws', async () => {
    vi.mocked(verifyCronRequest).mockRejectedValueOnce(new Response(null, { status: 401 }));
    const auth = `Bearer ${await machine.cronToken({ method: 'POST', path: '/v1/jobs/push-to-drain' })}`;
    const response = await action({ request: createRequest(auth) } as never);
    expect(response.status).toBe(401);
    expect(drainOneJob).not.toHaveBeenCalled();
  });

  it('still accepts api.queueConsumerSecret', async () => {
    const response = await action({ request: createRequest('Bearer test-secret') } as never);
    expect(response.status).toBe(202);
    expect(verifyCronRequest).not.toHaveBeenCalled();
  });
});
