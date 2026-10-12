// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bringPollForward } from './crossrefCallback.server.js';

const NOW = new Date('2026-10-07T10:00:02.000Z');

function makePrisma(deposit: { status: string; job_id: string | null } | null) {
  return {
    doiDeposit: { findUnique: vi.fn(async () => deposit) },
    job: { updateMany: vi.fn(async () => ({ count: 1 })) },
  } as any;
}

let prisma: ReturnType<typeof makePrisma>;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  prisma = makePrisma({ status: 'QUEUED', job_id: 'job-p16' });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('bringPollForward', () => {
  it('moves the scheduled poll of a queued deposit to now', async () => {
    const outcome = await bringPollForward(prisma, 'dep-1');

    expect(outcome).toBe('poll_brought_forward');
    expect(prisma.doiDeposit.findUnique).toHaveBeenCalledWith({
      where: { doi_batch_id: 'dep-1' },
      select: { status: true, job_id: true },
    });
    expect(prisma.job.updateMany).toHaveBeenCalledWith({
      where: { id: 'job-p16', status: 'SCHEDULED', job_type: 'CROSSREF_POLL' },
      data: { scheduled_at: NOW.toISOString(), date_modified: NOW.toISOString() },
    });
  });

  it.each([null, ''])('reports a missing id (%j) without a lookup', async (id) => {
    expect(await bringPollForward(prisma, id)).toBe('missing_id');
    expect(prisma.doiDeposit.findUnique).not.toHaveBeenCalled();
  });

  it('reports an id no deposit carries, such as the test-1 of a registration test', async () => {
    prisma = makePrisma(null);

    expect(await bringPollForward(prisma, 'test-1')).toBe('unknown_id');
    expect(prisma.job.updateMany).not.toHaveBeenCalled();
  });

  it.each(['SUCCEEDED', 'FAILED'])('leaves a %s deposit alone', async (status) => {
    prisma = makePrisma({ status, job_id: 'job-p16' });

    expect(await bringPollForward(prisma, 'dep-1')).toBe('settled');
    expect(prisma.job.updateMany).not.toHaveBeenCalled();
  });

  it('asks for a retry when the poll is running and has not scheduled the next one yet', async () => {
    prisma.job.updateMany.mockResolvedValue({ count: 0 });

    expect(await bringPollForward(prisma, 'dep-1')).toBe('no_scheduled_poll');
  });

  it('asks for a retry while the deposit job has not recorded the deposit as received', async () => {
    prisma = makePrisma({ status: 'PENDING', job_id: 'job-deposit' });

    expect(await bringPollForward(prisma, 'dep-1')).toBe('no_scheduled_poll');
    expect(prisma.job.updateMany).not.toHaveBeenCalled();
  });

  it('asks for a retry when a queued deposit has no job yet', async () => {
    prisma = makePrisma({ status: 'QUEUED', job_id: null });

    expect(await bringPollForward(prisma, 'dep-1')).toBe('no_scheduled_poll');
    expect(prisma.job.updateMany).not.toHaveBeenCalled();
  });
});
