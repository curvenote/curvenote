// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * POST /v1/jobs creates only CLI_CHECK jobs, and that allow-list lives
 * in the route, not in `ensureJobRow` or `enqueueAndDispatchJob`. The DOI jobs are created
 * in-process, never over HTTP: `insertJobRow` writes the row in the caller's transaction through
 * the real `ensureJobRow` (from the built `@curvenote/scms-server`, not mocked here), without the
 * `onExisting: 'reject'` option the route uses. These tests pin that the Crossref schedule keeps
 * working once the route refuses these types.
 */
const dispatchJobWithHandshake = vi.hoisted(() => vi.fn(async () => ({ messageId: '1' })));

vi.mock('@curvenote/scms-server', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dispatchJobWithHandshake,
}));

import { dispatchJob, insertJobRow } from './schedule.server.js';

type Row = Record<string, any>;

function fakeTx() {
  const jobs = new Map<string, Row>();
  const tx = {
    job: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => jobs.get(where.id) ?? null),
      create: vi.fn(async ({ data }: { data: Row }) => {
        jobs.set(data.id, data);
        return data;
      }),
    },
  };
  return { tx, jobs };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('the Crossref schedule creates its jobs in-process', () => {
  it.each(['CROSSREF_DEPOSIT', 'CROSSREF_POLL'] as const)(
    'insertJobRow writes a QUEUED %s job and its BLOCKED DOI_DEPOSIT_FAIL through the real ensureJobRow, and dispatchJob dispatches it',
    async (jobType) => {
      const { tx, jobs } = fakeTx();

      const { jobId } = await insertJobRow(tx as any, {
        jobType,
        payload: { depositId: 'd', siteId: 's', attempt: 1 },
        invokedById: 'user-1',
      });
      await dispatchJob(jobId, jobType);

      expect(jobs.get(jobId)).toMatchObject({
        job_type: jobType,
        status: 'QUEUED',
        invoked_by_id: 'user-1',
      });
      const failDependent = [...jobs.values()].find((row) => row.job_type === 'DOI_DEPOSIT_FAIL');
      expect(failDependent).toMatchObject({
        status: 'BLOCKED',
        depends_on_job_id: jobId,
        trigger_on: 'FAILURE',
      });
      expect(dispatchJobWithHandshake).toHaveBeenCalledWith({ id: jobId, job_type: jobType });
    },
  );

  it('insertJobRow writes a DOI_SERVICE_ADD job through the real ensureJobRow', async () => {
    const { tx, jobs } = fakeTx();

    const { jobId } = await insertJobRow(tx as any, {
      jobType: 'DOI_SERVICE_ADD',
      payload: { depositId: 'd', siteId: 's', attempt: 1 },
    });
    await dispatchJob(jobId, 'DOI_SERVICE_ADD');

    expect(jobs.get(jobId)).toMatchObject({ job_type: 'DOI_SERVICE_ADD', status: 'QUEUED' });
    expect(jobs.size).toBe(1);
    expect(dispatchJobWithHandshake).toHaveBeenCalledWith({
      id: jobId,
      job_type: 'DOI_SERVICE_ADD',
    });
  });

  it('a scheduled deposit is written SCHEDULED and is not refused by any type allow-list', async () => {
    const { tx, jobs } = fakeTx();
    const at = new Date(Date.now() + 60_000).toISOString();

    const { jobId } = await insertJobRow(tx as any, {
      jobType: 'CROSSREF_DEPOSIT',
      payload: { depositId: 'd', siteId: 's', attempt: 2 },
      scheduledAt: at,
    });

    expect(jobs.get(jobId)).toMatchObject({
      job_type: 'CROSSREF_DEPOSIT',
      status: 'SCHEDULED',
      scheduled_at: at,
    });
  });
});
