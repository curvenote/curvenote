/* eslint-disable import/no-extraneous-dependencies */
/**
 * `touchRunningJob` moves a RUNNING job's `date_modified`, so the stale job reaper
 * counts a renewal (and an exchange) as activity. Only a RUNNING job is written; it
 * never throws.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';

const updateMany = vi.hoisted(() => vi.fn());

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({ job: { updateMany } })),
}));

const { touchRunningJob } = await import('../../src/backend/jobs/tokenExchange/index.js');

describe('touchRunningJob', () => {
  let error: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    updateMany.mockReset();
    error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => error.mockRestore());

  test('writes date_modified on the job only while it is RUNNING', async () => {
    updateMany.mockResolvedValue({ count: 1 });
    await touchRunningJob('job-1');
    expect(updateMany).toHaveBeenCalledOnce();
    const [{ where, data }] = updateMany.mock.calls[0];
    expect(where).toEqual({ id: 'job-1', status: JobStatus.RUNNING });
    expect(Object.keys(data)).toEqual(['date_modified']);
    expect(Date.parse(data.date_modified)).not.toBeNaN();
  });

  test('never throws; logs the job id only', async () => {
    updateMany.mockRejectedValue(new Error('connection reset'));
    await expect(touchRunningJob('job-1')).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
    expect(JSON.stringify(error.mock.calls)).toContain('job-1');
  });
});
