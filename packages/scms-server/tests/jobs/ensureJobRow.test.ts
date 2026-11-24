/* eslint-disable import/no-extraneous-dependencies */
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { JobStatus, Prisma } from '@curvenote/scms-db';

const mockFindUnique = vi.fn();
const mockCreate = vi.fn();

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    job: {
      findUnique: mockFindUnique,
      create: mockCreate,
    },
  })),
}));

import { ensureJobRow } from '../../src/backend/jobs/enqueue/ensureJobRow.server.js';

describe('ensureJobRow', () => {
  beforeEach(() => {
    mockFindUnique.mockReset();
    mockCreate.mockReset();
  });

  test('creates QUEUED row when absent', async () => {
    mockFindUnique.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: 'job-1', status: JobStatus.QUEUED });

    await ensureJobRow(
      {
        job_id: 'job-1',
        job_type: 'LOOPBACK',
        payload: { test: true },
      },
      JobStatus.QUEUED,
    );

    expect(mockCreate).toHaveBeenCalledOnce();
    expect(mockCreate.mock.calls[0][0].data.status).toBe(JobStatus.QUEUED);
  });

  test('skips insert when row already exists', async () => {
    mockFindUnique.mockResolvedValue({ id: 'job-1', status: JobStatus.QUEUED });

    await ensureJobRow(
      {
        job_id: 'job-1',
        job_type: 'LOOPBACK',
        payload: {},
      },
      JobStatus.QUEUED,
    );

    expect(mockCreate).not.toHaveBeenCalled();
  });

  test('creates BLOCKED row with dependency fields', async () => {
    mockFindUnique.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: 'dep-1', status: JobStatus.BLOCKED });

    await ensureJobRow(
      {
        job_id: 'dep-1',
        job_type: 'CHECK',
        payload: {},
        depends_on_job_id: 'parent-1',
        trigger_on: 'success',
      },
      JobStatus.BLOCKED,
    );

    expect(mockCreate.mock.calls[0][0].data).toMatchObject({
      status: JobStatus.BLOCKED,
      depends_on_job_id: 'parent-1',
      trigger_on: 'SUCCESS',
    });
  });
});

/**
 * POST /v1/jobs reaches `ensureJobRow` with `onExisting: 'reject'`
 * (through `enqueueAndDispatchJob({ onExistingId: 'reject' })`), so a caller-chosen id that already
 * exists is a 409 and the existing row is neither returned nor changed. Internal callers pass
 * nothing and keep the idempotent insert. The option is the fourth argument, after the
 * transaction client.
 */
describe('ensureJobRow onExisting', () => {
  const existingRow = {
    id: 'job-1',
    job_type: 'PUBLISH',
    status: JobStatus.CANCELLED,
    invoked_by_id: 'owner-1',
    results: { owner: 'results' },
  };

  async function caughtStatus(promise: Promise<unknown>): Promise<number | 'resolved' | unknown> {
    try {
      await promise;
    } catch (err) {
      if (err instanceof Response) return err.status;
      return err;
    }
    return 'resolved';
  }

  beforeEach(() => {
    mockFindUnique.mockReset();
    mockCreate.mockReset();
  });

  test('ensureJobRow default returns the existing row (unchanged)', async () => {
    mockFindUnique.mockResolvedValue(existingRow);

    const row = await ensureJobRow(
      { job_id: 'job-1', job_type: 'CONVERTER_TASK', payload: {}, invoked_by_id: 'attacker-1' },
      JobStatus.QUEUED,
    );

    expect(row).toEqual(existingRow);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  test("onExisting: 'return' returns the existing row", async () => {
    mockFindUnique.mockResolvedValue(existingRow);

    const row = await ensureJobRow(
      { job_id: 'job-1', job_type: 'CONVERTER_TASK', payload: {} },
      JobStatus.QUEUED,
      undefined,
      { onExisting: 'return' },
    );

    expect(row).toEqual(existingRow);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  test('ensureJobRow with onExisting reject throws 409', async () => {
    mockFindUnique.mockResolvedValue(existingRow);

    const status = await caughtStatus(
      ensureJobRow(
        { job_id: 'job-1', job_type: 'CLI_CHECK', payload: {}, invoked_by_id: 'attacker-1' },
        JobStatus.QUEUED,
        undefined,
        { onExisting: 'reject' },
      ),
    );

    expect(status).toBe(409);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  test('a P2002 on create (a concurrent insert of the same id) with onExisting reject is 409', async () => {
    mockFindUnique.mockResolvedValue(null);
    mockCreate.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed on the fields: (`id`)', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['id'] },
      }),
    );

    const status = await caughtStatus(
      ensureJobRow(
        { job_id: 'job-1', job_type: 'CLI_CHECK', payload: {} },
        JobStatus.QUEUED,
        undefined,
        { onExisting: 'reject' },
      ),
    );

    expect(status).toBe(409);
  });

  test('onExisting reject still creates a row whose id is new', async () => {
    mockFindUnique.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: 'job-2', status: JobStatus.QUEUED });

    await ensureJobRow(
      { job_id: 'job-2', job_type: 'CLI_CHECK', payload: {}, invoked_by_id: 'user-1' },
      JobStatus.QUEUED,
      undefined,
      { onExisting: 'reject' },
    );

    expect(mockCreate).toHaveBeenCalledOnce();
    expect(mockCreate.mock.calls[0][0].data).toMatchObject({
      id: 'job-2',
      job_type: 'CLI_CHECK',
      invoked_by_id: 'user-1',
    });
  });
});
