// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Context } from '../../../context.server.js';
import { peerStatusHandler } from './status.server.js';

const mocks = vi.hoisted(() => ({
  schedulePeerDelivery: vi.fn(),
  transition: vi.fn(),
  takeStatusText: vi.fn(),
  metadata: { value: null as unknown },
}));

vi.mock('./receiver.server.js', () => ({
  NO_RECEIVER: 'no receiver',
  jobReceiver: async () => ({ transition: mocks.transition }),
}));

vi.mock('./schedule.server.js', () => ({ schedulePeerDelivery: mocks.schedulePeerDelivery }));

vi.mock('../db.server.js', () => ({
  dbUpdateJob: async (id: string, update: Record<string, unknown>) => ({ id, ...update }),
}));

vi.mock('../../../peer/statusText.server.js', () => ({ takeStatusText: mocks.takeStatusText }));

vi.mock('../../../prisma.server.js', () => ({
  getPrismaClient: async () => ({
    submissionVersion: {
      findUniqueOrThrow: async () => ({
        transition: { name: 'start_screening' },
        metadata: mocks.metadata.value,
      }),
    },
    peerReceivedVersion: { findUnique: async () => ({ received_submission_id: 'b-1' }) },
  }),
}));

const ctx = {} as Context;

function job(payload: Record<string, unknown>) {
  return { id: 'job-1', job_type: 'PEER_STATUS', payload, invoked_by_id: 'user-1' };
}

afterEach(() => {
  mocks.metadata.value = null;
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe('peerStatusHandler', () => {
  test('a scheduler that throws leaves a changed status completed', async () => {
    mocks.transition.mockResolvedValue({ ok: true, state: 'IN_SCREENING' });
    mocks.schedulePeerDelivery.mockRejectedValue(new Error('lock timeout'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await peerStatusHandler(ctx, job({ submission_version_id: 'sv-1' }));
    expect(result).toMatchObject({ status: 'COMPLETED' });
    expect(log).toHaveBeenCalledOnce();
  });

  test('a payload without a submission version still schedules the next delivery', async () => {
    await expect(peerStatusHandler(ctx, job({}))).rejects.toThrow();
    expect(mocks.schedulePeerDelivery).toHaveBeenCalledOnce();
  });

  test('a status change with no text takes nothing from the version', async () => {
    mocks.transition.mockResolvedValue({ ok: true, state: 'IN_SCREENING' });
    mocks.metadata.value = { version: 1 };
    await peerStatusHandler(ctx, job({ submission_version_id: 'sv-1' }));
    expect(mocks.takeStatusText).not.toHaveBeenCalled();
    expect(mocks.transition).toHaveBeenCalledWith({ bId: 'b-1', transition: 'start_screening' });
  });

  test('a status change with text takes it and sends its fields', async () => {
    mocks.transition.mockResolvedValue({ ok: true, state: 'IN_SCREENING' });
    const text = { transition: 'start_screening', fields: { notes: 'Check the figures' } };
    mocks.metadata.value = { version: 1, statusText: text };
    mocks.takeStatusText.mockResolvedValue(text);
    await peerStatusHandler(ctx, job({ submission_version_id: 'sv-1' }));
    expect(mocks.takeStatusText).toHaveBeenCalledWith('sv-1');
    expect(mocks.transition).toHaveBeenCalledWith({
      bId: 'b-1',
      transition: 'start_screening',
      data: { notes: 'Check the figures' },
    });
  });

  test('text left by a different status change is cleared and not sent', async () => {
    mocks.transition.mockResolvedValue({ ok: true, state: 'IN_SCREENING' });
    const text = { transition: 'request_changes', fields: { notes: 'Add the ethics statement' } };
    mocks.metadata.value = { version: 1, statusText: text };
    mocks.takeStatusText.mockResolvedValue(text);
    await peerStatusHandler(ctx, job({ submission_version_id: 'sv-1' }));
    expect(mocks.takeStatusText).toHaveBeenCalledWith('sv-1');
    expect(mocks.transition).toHaveBeenCalledWith({ bId: 'b-1', transition: 'start_screening' });
  });
});
