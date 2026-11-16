// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  failDeposit: vi.fn(),
  findUnique: vi.fn(),
  findJob: vi.fn(),
  dbUpdateJob: vi.fn(),
}));
vi.mock('../registration/result.server.js', () => ({ failDeposit: mocks.failDeposit }));
vi.mock('@curvenote/scms-server', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPrismaClient: async () => ({
    doiDeposit: { findUnique: mocks.findUnique },
    job: { findUnique: mocks.findJob },
  }),
  dbUpdateJob: mocks.dbUpdateJob,
}));

import { doiDepositFailHandler } from './failedJob.server.js';

const ctx = { $config: { api: { submissionsServiceAccount: { id: 'sa-1' } } } } as any;
const job = {
  id: 'job-f3',
  job_type: 'DOI_DEPOSIT_FAIL',
  payload: { depositId: 'dep-1', failedJobId: 'job-p3' },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  mocks.findUnique.mockResolvedValue({ id: 'dep-1', status: 'QUEUED', job_id: 'job-p3' });
  mocks.findJob.mockResolvedValue({ status: 'FAILED' });
});

describe('doiDepositFailHandler', () => {
  it('fails a queued attempt as unconfirmed while the failed job is its current job', async () => {
    await doiDepositFailHandler(ctx, job);

    expect(mocks.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'dep-1' } }),
    );
    expect(mocks.failDeposit).toHaveBeenCalledWith(expect.anything(), {
      deposit: expect.objectContaining({ id: 'dep-1' }),
      error: 'result_unconfirmed',
      userId: 'sa-1',
      config: ctx.$config,
    });
    expect(mocks.dbUpdateJob).toHaveBeenCalledWith(
      'job-f3',
      expect.objectContaining({ status: 'COMPLETED' }),
    );
  });

  it('fails an attempt Crossref has not received with internal_error', async () => {
    mocks.findUnique.mockResolvedValue({ id: 'dep-1', status: 'PENDING', job_id: 'job-d1' });

    await doiDepositFailHandler(ctx, {
      ...job,
      payload: { depositId: 'dep-1', failedJobId: 'job-d1' },
    });

    expect(mocks.failDeposit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ error: 'internal_error' }),
    );
  });

  it("carries the failed job's last non-blank message into its own message and the error log", async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause =
      'Handler failed: Crossref config is missing or invalid: app.extensions.sites.crossref.password';
    mocks.findJob.mockResolvedValue({ status: 'FAILED', messages: [cause, '  '] });

    await doiDepositFailHandler(ctx, job);

    const message = `deposit dep-1: job-p3 failed (${cause}); attempt failed`;
    expect(mocks.dbUpdateJob).toHaveBeenCalledWith('job-f3', {
      status: 'COMPLETED',
      message,
    });
    expect(error).toHaveBeenCalledWith('[doi-job]', 'job-f3', message);
  });

  it('leaves the attempt alone once another job acts on it', async () => {
    mocks.findUnique.mockResolvedValue({ id: 'dep-1', status: 'QUEUED', job_id: 'job-p4' });

    await doiDepositFailHandler(ctx, job);

    expect(mocks.failDeposit).not.toHaveBeenCalled();
    expect(mocks.dbUpdateJob).toHaveBeenCalledWith(
      'job-f3',
      expect.objectContaining({ status: 'COMPLETED' }),
    );
  });

  it('fails the attempt when its current job was cancelled', async () => {
    mocks.findJob.mockResolvedValue({ status: 'CANCELLED' });

    await doiDepositFailHandler(ctx, job);

    expect(mocks.failDeposit).toHaveBeenCalledOnce();
  });

  it.each(['RUNNING', 'COMPLETED', 'QUEUED'])(
    'leaves the attempt alone while its current job is %s, so a job created by hand cannot fail it',
    async (status) => {
      mocks.findJob.mockResolvedValue({ status });

      await doiDepositFailHandler(ctx, job);

      expect(mocks.findJob).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'job-p3' } }),
      );
      expect(mocks.failDeposit).not.toHaveBeenCalled();
      expect(mocks.dbUpdateJob).toHaveBeenCalledWith(
        'job-f3',
        expect.objectContaining({ status: 'COMPLETED' }),
      );
    },
  );

  it('leaves the attempt alone when its current job does not exist', async () => {
    mocks.findJob.mockResolvedValue(null);

    await doiDepositFailHandler(ctx, job);

    expect(mocks.failDeposit).not.toHaveBeenCalled();
  });

  it('does nothing when the deposit is gone', async () => {
    mocks.findUnique.mockResolvedValue(null);

    await doiDepositFailHandler(ctx, job);

    expect(mocks.failDeposit).not.toHaveBeenCalled();
  });
});
