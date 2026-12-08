// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Context } from '../../../context.server.js';
import { peerDeliverHandler } from './deliver.server.js';

const mocks = vi.hoisted(() => ({
  flush: vi.fn(),
  schedulePeerDelivery: vi.fn(),
}));

vi.mock('./receiver.server.js', () => ({
  NO_RECEIVER: 'no receiver',
  jobReceiver: async () => ({ flush: mocks.flush }),
}));

vi.mock('./schedule.server.js', () => ({ schedulePeerDelivery: mocks.schedulePeerDelivery }));

vi.mock('../db.server.js', () => ({
  dbUpdateJob: async (id: string, update: Record<string, unknown>) => ({ id, ...update }),
}));

const ctx = {} as Context;
const job = { id: 'job-1', job_type: 'PEER_DELIVER', payload: {} };

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe('peerDeliverHandler', () => {
  test('a flush that throws still schedules the next delivery', async () => {
    mocks.flush.mockRejectedValue(new Error('database gone'));
    await expect(peerDeliverHandler(ctx, job)).rejects.toThrow('database gone');
    expect(mocks.schedulePeerDelivery).toHaveBeenCalledOnce();
  });

  test('a scheduler that throws leaves the job completed', async () => {
    mocks.schedulePeerDelivery.mockRejectedValue(new Error('lock timeout'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await peerDeliverHandler(ctx, job);
    expect(result).toMatchObject({ status: 'COMPLETED' });
    expect(log).toHaveBeenCalledOnce();
  });
});
