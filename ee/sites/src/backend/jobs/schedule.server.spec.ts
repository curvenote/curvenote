// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ ensureJobRow: vi.fn(), dispatchJobWithHandshake: vi.fn() }));
vi.mock('@curvenote/scms-server', () => server);

import { dispatchJob, insertJobRow } from './schedule.server.js';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('insertJobRow', () => {
  it('inserts a QUEUED row when not scheduled', async () => {
    const tx = {} as any;
    const result = await insertJobRow(tx, {
      jobType: 'CROSSREF_DEPOSIT',
      payload: { depositId: 'd', siteId: 's', attempt: 1 },
    });
    expect(server.ensureJobRow).toHaveBeenCalledWith(
      expect.objectContaining({
        job_id: result.jobId,
        job_type: 'CROSSREF_DEPOSIT',
        payload: { depositId: 'd', siteId: 's', attempt: 1 },
      }),
      'QUEUED',
      tx,
    );
  });

  it('inserts a SCHEDULED row with scheduled_at when given a future time', async () => {
    const tx = {} as any;
    const at = new Date(Date.now() + 60_000).toISOString();
    await insertJobRow(tx, {
      jobType: 'CROSSREF_DEPOSIT',
      payload: { depositId: 'd', siteId: 's', attempt: 2 },
      scheduledAt: at,
    });
    expect(server.ensureJobRow).toHaveBeenCalledWith(
      expect.objectContaining({ scheduled_at: at }),
      'SCHEDULED',
      tx,
    );
  });

  it('accepts a CROSSREF_POLL job', async () => {
    const tx = {} as any;
    await insertJobRow(tx, {
      jobType: 'CROSSREF_POLL',
      payload: { depositId: 'd', siteId: 's', attempt: 1 },
    });
    expect(server.ensureJobRow).toHaveBeenCalledWith(
      expect.objectContaining({ job_type: 'CROSSREF_POLL' }),
      'QUEUED',
      tx,
    );
  });

  it.each(['CROSSREF_DEPOSIT', 'CROSSREF_POLL'] as const)(
    'gives a %s job a blocked DOI_DEPOSIT_FAIL that runs only if it fails',
    async (jobType) => {
      const tx = {} as any;
      const result = await insertJobRow(tx, {
        jobType,
        payload: { depositId: 'd', siteId: 's', attempt: 1 },
        invokedById: 'user-1',
      });
      expect(server.ensureJobRow).toHaveBeenLastCalledWith(
        expect.objectContaining({
          job_type: 'DOI_DEPOSIT_FAIL',
          payload: { depositId: 'd', failedJobId: result.jobId },
          invoked_by_id: 'user-1',
          depends_on_job_id: result.jobId,
          trigger_on: 'failure',
        }),
        'BLOCKED',
        tx,
      );
    },
  );

  it('gives a DOI_SERVICE_ADD job no DOI_DEPOSIT_FAIL', async () => {
    await insertJobRow({} as any, {
      jobType: 'DOI_SERVICE_ADD',
      payload: { depositId: 'd', siteId: 's', attempt: 1 },
    });
    expect(server.ensureJobRow).toHaveBeenCalledOnce();
  });

  it('dispatches through the handshake', async () => {
    await dispatchJob('job-1', 'CROSSREF_DEPOSIT');
    expect(server.dispatchJobWithHandshake).toHaveBeenCalledWith({
      id: 'job-1',
      job_type: 'CROSSREF_DEPOSIT',
    });
  });
});
