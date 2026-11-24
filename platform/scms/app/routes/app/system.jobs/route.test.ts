/* eslint-disable import/no-extraneous-dependencies */
/**
 * The system admin's "redispatch queued job" action bumps the job's
 * token version before it dispatches again, so every job token minted for an earlier dispatch
 * stops verifying.
 *
 * `update-endpoint` on /app/system/jobs with no URL is the caller's mistake: 400 in the
 * route action error shape, before anything is written (it was a 500).
 *
 * The wrapper, the database and the dispatch are mocked.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsServer from '@curvenote/scms-server';
import { routeCtx, users } from '@curvenote/scms-server/testing';

const { calls, prisma, bumpJobTokenVersion, dispatchJobWithHandshake, setJobQueueDrainUrl } =
  vi.hoisted(() => {
    const order: string[] = [];
    return {
      calls: order,
      prisma: { job: { findUnique: vi.fn() } },
      bumpJobTokenVersion: vi.fn(async (jobId: string) => {
        order.push(`bump:${jobId}`);
        return 2;
      }),
      dispatchJobWithHandshake: vi.fn(async (job: { id: string }) => {
        order.push(`dispatch:${job.id}`);
        return { messageId: 7 };
      }),
      setJobQueueDrainUrl: vi.fn(),
    };
  });

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsServer>();
  return {
    ...actual,
    withAppSystemContext: vi.fn(async () => routeCtx({ user: users.systemAdmin() })),
    getPrismaClient: vi.fn(async () => prisma),
    bumpJobTokenVersion,
    dispatchJobWithHandshake,
    setJobQueueDrainUrl,
  };
});
vi.mock('../../../extensions/server', () => ({ extensions: [] }));
vi.mock('../../../lib/job-queue-consumer.server', () => ({ consumeJobQueueMessage: vi.fn() }));

const { action } = await import('./route');

function post(fields: Record<string, string>) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  const request = new Request('http://localhost/app/system/jobs', { method: 'POST', body });
  return action({ request, params: {}, context: {} } as any);
}

function redispatch(jobId = 'job-1') {
  return post({ intent: 'redispatch-queued-job', jobId });
}

function queuedJob(overrides: Record<string, unknown> = {}) {
  return {
    id: 'job-1',
    job_type: 'CONVERTER_TASK',
    status: 'QUEUED',
    date_modified: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
    ...overrides,
  };
}

describe('redispatch-queued-job', () => {
  beforeEach(() => {
    calls.splice(0);
    vi.clearAllMocks();
  });

  it('redispatch bumps the token version before it dispatches', async () => {
    prisma.job.findUnique.mockResolvedValue(queuedJob());
    const result = (await redispatch()) as { data: Record<string, unknown> };
    expect(result.data).toMatchObject({ ok: true, job_id: 'job-1', messageId: 7 });
    expect(calls).toEqual(['bump:job-1', 'dispatch:job-1']);
  });

  it('a job that cannot be redispatched is not bumped', async () => {
    for (const job of [
      null,
      queuedJob({ status: 'RUNNING' }),
      queuedJob({ job_type: 'CLI_CHECK' }),
      queuedJob({ date_modified: new Date().toISOString() }),
    ]) {
      prisma.job.findUnique.mockResolvedValue(job);
      await redispatch();
    }
    expect(bumpJobTokenVersion).not.toHaveBeenCalled();
    expect(dispatchJobWithHandshake).not.toHaveBeenCalled();
  });

  it('a failed bump does not dispatch (500)', async () => {
    prisma.job.findUnique.mockResolvedValue(queuedJob());
    bumpJobTokenVersion.mockRejectedValueOnce(new Error('db down'));
    const result = (await redispatch()) as {
      data: Record<string, unknown>;
      init?: { status?: number };
    };
    expect(result.init?.status).toBe(500);
    expect(dispatchJobWithHandshake).not.toHaveBeenCalled();
  });
});

describe('system.jobs update-endpoint', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each<Record<string, string>>([{}, { url: '' }, { url: '   ' }])(
    'with no URL (%o) returns 400 in the general error shape, and writes nothing',
    async (fields) => {
      const result = await post({ intent: 'update-endpoint', ...fields });
      expect((result as { init?: { status?: number } }).init?.status).toBe(400);
      expect((result as { data?: unknown }).data).toMatchObject({
        error: { type: 'general', message: expect.any(String) },
      });
      expect(setJobQueueDrainUrl).not.toHaveBeenCalled();
    },
  );

  it('with a URL still saves it', async () => {
    const result = await post({ intent: 'update-endpoint', url: 'https://scms.test/drain' });
    expect((result as { data?: unknown }).data).toMatchObject({ ok: true });
    expect(setJobQueueDrainUrl).toHaveBeenCalledWith('https://scms.test/drain');
  });
});
