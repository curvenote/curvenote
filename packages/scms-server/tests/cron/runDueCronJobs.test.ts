/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CronJobTargetAuth, CronJobTargetType } from '@curvenote/scms-db';
import { CronEndpointScopes } from '@curvenote/scms-core';
import { testConfig } from '../../src/testing/index.js';
import { peekTokenType, verifyCronToken } from '../../src/backend/machine-tokens/index.js';
import { verifyEndpointScopedHandshake } from '../../src/backend/cron/scopes.js';

const TEXT_INTEGRITY_RETRY_SWEEP_SCOPE = 'POST:/v1/hooks/text-integrity/retry-sweep';

function sqlText(arg: unknown): string {
  const candidate = arg as { sql?: string; strings?: string[] };
  if (typeof candidate?.sql === 'string') return candidate.sql;
  if (Array.isArray(candidate?.strings)) return candidate.strings.join(' ');
  return String(arg);
}

const mockTxSelectQueryRaw = vi.fn();
const mockTxExecuteRaw = vi.fn();
const mockTxCronJobUpdate = vi.fn();
const mockClaimQueryRaw = vi.fn();
const mockFindUnique = vi.fn();
const mockCronJobUpdate = vi.fn();
const mockEnqueueAndDispatchJob = vi.fn();
const mockFetch = vi.fn();

const tx = {
  $executeRaw: mockTxExecuteRaw,
  $queryRaw: mockTxSelectQueryRaw,
  cronJob: { update: mockTxCronJobUpdate },
};

const mockPrisma = {
  $transaction: vi.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
  $queryRaw: mockClaimQueryRaw,
  cronJob: { findUnique: mockFindUnique, update: mockCronJobUpdate },
};

const state = vi.hoisted(() => ({ config: undefined as any }));

function cronConfig(overrides: Record<string, unknown> = {}) {
  return testConfig({
    api: {
      url: 'http://localhost:3031/v1',
      submissionsServiceAccount: { id: 'svc-account' },
      ...overrides,
    },
  });
}

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => state.config),
}));

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => mockPrisma),
}));

vi.mock('../../src/backend/jobs/enqueue/enqueueAndDispatchJob.server.js', () => ({
  enqueueAndDispatchJob: (...args: unknown[]) => mockEnqueueAndDispatchJob(...args),
}));

vi.stubGlobal('fetch', (...args: unknown[]) => mockFetch(...args));

beforeEach(() => {
  state.config = cronConfig();
});

const { runDueCronJobs, runCronJobNow } =
  await import('../../src/backend/cron/runDueCronJobs.server.js');

function jobRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'cron-1',
    name: 'sweep',
    schedule: '* * * * *',
    timezone: 'UTC',
    enabled: true,
    target_type: CronJobTargetType.JOB,
    target_url: null,
    http_method: 'POST',
    target_auth: 'NONE',
    target_scope: null,
    headers: null,
    payload: null,
    job_type: 'CHECK',
    job_payload: {},
    last_run_at: null,
    next_run_at: '2026-07-03T12:00:00.000Z',
    last_status: null,
    last_error: null,
    last_run_ms: null,
    running_since: null,
    created_by: null,
    date_created: '2026-07-01T00:00:00.000Z',
    date_modified: '2026-07-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('runDueCronJobs claim', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnqueueAndDispatchJob.mockResolvedValue({ job_id: 'job-1', status: 'DISPATCHED' });
    mockCronJobUpdate.mockResolvedValue({});
  });

  it('sets running_since via a single bulk UPDATE when claiming due jobs at tick time', async () => {
    const due = jobRow();
    mockTxSelectQueryRaw
      .mockResolvedValueOnce([due]) // SELECT ... FOR UPDATE SKIP LOCKED
      .mockResolvedValueOnce([{ ...due, running_since: '2026-07-03T12:00:00.000Z' }]); // bulk UPDATE ... RETURNING

    const result = await runDueCronJobs(10);

    expect(result.claimed).toBe(1);
    expect(mockTxSelectQueryRaw).toHaveBeenCalledTimes(2);
    expect(mockTxCronJobUpdate).not.toHaveBeenCalled();
    const bulkUpdateSql = sqlText(mockTxSelectQueryRaw.mock.calls[1]![0]);
    expect(bulkUpdateSql).toContain('UPDATE "CronJob"');
    expect(bulkUpdateSql).toContain('FROM (VALUES');
    // recordCronRun clears the lease again after execution.
    expect(mockCronJobUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ running_since: null }) }),
    );
  });

  it('does not issue a bulk UPDATE when nothing is due', async () => {
    mockTxSelectQueryRaw.mockResolvedValueOnce([]);

    const result = await runDueCronJobs(10);

    expect(result.claimed).toBe(0);
    expect(mockTxSelectQueryRaw).toHaveBeenCalledTimes(1);
  });

  it('disables a due job with an invalid schedule and still claims other due jobs', async () => {
    const goodJob = jobRow({ id: 'cron-good', name: 'good' });
    const badJob = jobRow({
      id: 'cron-bad',
      name: 'bad',
      schedule: 'not a cron',
    });
    mockTxSelectQueryRaw
      .mockResolvedValueOnce([badJob, goodJob])
      .mockResolvedValueOnce([{ ...goodJob, running_since: '2026-07-03T12:00:00.000Z' }]);
    mockTxCronJobUpdate.mockResolvedValue({});

    const result = await runDueCronJobs(10);

    expect(result.claimed).toBe(1);
    expect(mockTxCronJobUpdate).toHaveBeenCalledWith({
      where: { id: 'cron-bad' },
      data: expect.objectContaining({
        enabled: false,
        next_run_at: null,
        running_since: null,
        last_status: 'FAILED',
        last_error: expect.stringMatching(/^Invalid schedule:/),
      }),
    });
    expect(mockTxSelectQueryRaw).toHaveBeenCalledTimes(2);
    expect(mockEnqueueAndDispatchJob).toHaveBeenCalledOnce();
  });

  it('disables invalid-schedule jobs without a bulk claim UPDATE when none are claimable', async () => {
    const badJob = jobRow({ id: 'cron-bad', name: 'bad', schedule: 'not a cron' });
    mockTxSelectQueryRaw.mockResolvedValueOnce([badJob]);
    mockTxCronJobUpdate.mockResolvedValue({});

    const result = await runDueCronJobs(10);

    expect(result).toEqual({ claimed: 0, succeeded: 0, failed: 0 });
    expect(mockTxSelectQueryRaw).toHaveBeenCalledTimes(1);
    expect(mockTxCronJobUpdate).toHaveBeenCalledOnce();
    expect(mockEnqueueAndDispatchJob).not.toHaveBeenCalled();
  });
});

describe('runDueCronJobs execution', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCronJobUpdate.mockResolvedValue({});
  });

  it('runs independent due jobs concurrently and aggregates succeeded/failed correctly', async () => {
    const jobA = jobRow({ id: 'cron-a', name: 'job-a', job_type: 'CHECK_A' });
    const jobB = jobRow({ id: 'cron-b', name: 'job-b', job_type: 'CHECK_B' });
    mockTxSelectQueryRaw.mockResolvedValueOnce([jobA, jobB]).mockResolvedValueOnce([jobA, jobB]);
    mockEnqueueAndDispatchJob.mockImplementation(async (args: { job_type: string }) => {
      if (args.job_type === 'CHECK_A') {
        return { job_id: 'dispatched-a', status: 'DISPATCHED' };
      }
      if (args.job_type === 'CHECK_B') {
        throw new Error('dispatch failed for job-b');
      }
      throw new Error(`unexpected job_type: ${args.job_type}`);
    });

    const result = await runDueCronJobs(10);

    expect(result).toEqual({ claimed: 2, succeeded: 1, failed: 1 });
    expect(mockEnqueueAndDispatchJob).toHaveBeenCalledTimes(2);
    // Both jobs get their run recorded regardless of which one failed.
    expect(mockCronJobUpdate).toHaveBeenCalledTimes(2);
    expect(mockCronJobUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'cron-a' },
        data: expect.objectContaining({ last_status: 'SUCCESS' }),
      }),
    );
    expect(mockCronJobUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'cron-b' },
        data: expect.objectContaining({
          last_status: 'FAILED',
          last_error: 'dispatch failed for job-b',
        }),
      }),
    );
  });

  it('executes HTTP crons with scope-resolved target_url', async () => {
    const httpJob = jobRow({
      id: 'cron-http',
      name: 'retry-sweep',
      target_type: CronJobTargetType.HTTP,
      target_url: null,
      target_auth: CronJobTargetAuth.HANDSHAKE,
      target_scope: TEXT_INTEGRITY_RETRY_SWEEP_SCOPE,
      job_type: null,
      job_payload: null,
    });
    mockTxSelectQueryRaw.mockResolvedValueOnce([httpJob]).mockResolvedValueOnce([httpJob]);
    mockFetch.mockResolvedValue({ status: 200, text: async () => '' });

    const result = await runDueCronJobs(10);

    expect(result).toEqual({ claimed: 1, succeeded: 1, failed: 0 });
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3031/v1/hooks/text-integrity/retry-sweep',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: expect.stringMatching(/^Bearer /),
        }),
      }),
    );
  });

  it('records failure when scope-resolved HTTP cron has no target_scope', async () => {
    const httpJob = jobRow({
      id: 'cron-http',
      name: 'missing-scope',
      target_type: CronJobTargetType.HTTP,
      target_url: null,
      target_auth: CronJobTargetAuth.NONE,
      target_scope: null,
      job_type: null,
      job_payload: null,
    });
    mockTxSelectQueryRaw.mockResolvedValueOnce([httpJob]).mockResolvedValueOnce([httpJob]);

    const result = await runDueCronJobs(10);

    expect(result).toEqual({ claimed: 1, succeeded: 0, failed: 1 });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockCronJobUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          last_status: 'FAILED',
          last_error: 'HTTP cron missing target_url',
        }),
      }),
    );
  });
});

describe('runCronJobNow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnqueueAndDispatchJob.mockResolvedValue({ job_id: 'job-1', status: 'DISPATCHED' });
    mockCronJobUpdate.mockResolvedValue({});
  });

  it('claims and executes when no lease is held', async () => {
    mockClaimQueryRaw.mockResolvedValue([jobRow({ running_since: null })]);

    await runCronJobNow('cron-1');

    expect(mockEnqueueAndDispatchJob).toHaveBeenCalledOnce();
    expect(mockCronJobUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ running_since: null }) }),
    );
  });

  it('rejects with "already running" when a live lease is held and the job exists', async () => {
    mockClaimQueryRaw.mockResolvedValue([]);
    mockFindUnique.mockResolvedValue(jobRow({ running_since: new Date().toISOString() }));

    await expect(runCronJobNow('cron-1')).rejects.toThrow(/already running/);
    expect(mockEnqueueAndDispatchJob).not.toHaveBeenCalled();
  });

  it('throws "not found" when the job does not exist at all', async () => {
    mockClaimQueryRaw.mockResolvedValue([]);
    mockFindUnique.mockResolvedValue(null);

    await expect(runCronJobNow('missing')).rejects.toThrow(/not found/);
    expect(mockEnqueueAndDispatchJob).not.toHaveBeenCalled();
  });
});

/**
 * The tick mints what `api.machineTokenFormats.cron` says. Under `scoped` a cron token is
 * minted only for a registered endpoint (`target_scope` is free text), and a JOB row may
 * not enqueue a job that would need a person's job token, or PUBLISH / UNPUBLISH.
 */
describe('runDueCronJobs and api.machineTokenFormats.cron', () => {
  const REGISTERED = new Set<string>(Object.values(CronEndpointScopes));

  function httpRow(scope: string, overrides: Partial<Record<string, unknown>> = {}) {
    return jobRow({
      id: 'cron-http',
      name: 'http',
      target_type: CronJobTargetType.HTTP,
      target_url: null,
      target_auth: CronJobTargetAuth.HANDSHAKE,
      target_scope: scope,
      job_type: null,
      job_payload: null,
      ...overrides,
    });
  }

  function due(row: ReturnType<typeof jobRow>) {
    mockTxSelectQueryRaw.mockResolvedValueOnce([row]).mockResolvedValueOnce([row]);
  }

  function sentBearer(): string {
    expect(mockFetch).toHaveBeenCalledOnce();
    const auth = mockFetch.mock.calls[0][1].headers.Authorization as string;
    expect(auth).toMatch(/^Bearer /);
    return auth.slice('Bearer '.length);
  }

  function recordedError(): string | null | undefined {
    const call = mockCronJobUpdate.mock.calls.find(([arg]) => arg.data?.last_status);
    return call?.[0].data.last_error;
  }

  function headerOf(token: string) {
    return JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8'));
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockCronJobUpdate.mockResolvedValue({});
    mockEnqueueAndDispatchJob.mockResolvedValue({ job_id: 'job-1', status: 'DISPATCHED' });
    mockFetch.mockResolvedValue({ status: 200, text: async () => '' });
  });

  it('cron: legacy mints a scoped handshake (today)', async () => {
    due(httpRow(CronEndpointScopes.LOOPBACK));
    const result = await runDueCronJobs(10);
    expect(result).toEqual({ claimed: 1, succeeded: 1, failed: 0 });
    const token = sentBearer();
    expect(peekTokenType(token)).toBe('legacy');
    expect(
      verifyEndpointScopedHandshake(`Bearer ${token}`, state.config, CronEndpointScopes.LOOPBACK)
        .endpoint_scope,
    ).toBe(CronEndpointScopes.LOOPBACK);
  });

  it('cron: legacy mints for an unregistered target_scope, as today', async () => {
    due(httpRow('POST:/v1/hooks/test-ext/sweep'));
    expect(await runDueCronJobs(10, { cronEndpoints: REGISTERED })).toMatchObject({
      succeeded: 1,
    });
    expect(peekTokenType(sentBearer())).toBe('legacy');
  });

  it('cron: scoped mints a cron token for a registered endpoint', async () => {
    state.config = cronConfig({ machineTokenFormats: { cron: 'scoped' } });
    due(httpRow(CronEndpointScopes.LOOPBACK));
    const result = await runDueCronJobs(10, { cronEndpoints: REGISTERED });
    expect(result).toEqual({ claimed: 1, succeeded: 1, failed: 0 });
    const token = sentBearer();
    expect(headerOf(token).typ).toBe('scms-cron+jwt');
    expect(mockFetch.mock.calls[0][0]).toBe('http://localhost:3031/v1/loopback');
    const { loadMachineTokenKeys } = await import('../../src/backend/machine-tokens/index.js');
    const verified = await verifyCronToken(token, (await loadMachineTokenKeys(state.config))!);
    expect(verified.ok && verified.claims.authorization_details).toEqual([
      { type: 'endpoint', method: 'POST', path: '/v1/loopback', actions: ['invoke'] },
    ]);
  });

  it('cron: scoped refuses to mint for an unregistered target_scope and records the error', async () => {
    state.config = cronConfig({ machineTokenFormats: { cron: 'scoped' } });
    due(httpRow('POST:/v1/hooks/test-ext/sweep'));
    const result = await runDueCronJobs(10, { cronEndpoints: REGISTERED });
    expect(result).toEqual({ claimed: 1, succeeded: 0, failed: 1 });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(recordedError()).toBe('Cron endpoint POST:/v1/hooks/test-ext/sweep is not registered');
  });

  it('cron: scoped with no cronEndpoints set refuses every HANDSHAKE row', async () => {
    state.config = cronConfig({ machineTokenFormats: { cron: 'scoped' } });
    due(httpRow(CronEndpointScopes.LOOPBACK));
    expect(await runDueCronJobs(10)).toEqual({ claimed: 1, succeeded: 0, failed: 1 });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(recordedError()).toBe('Cron endpoint POST:/v1/loopback is not registered');
  });

  it('cron: scoped leaves a row without HANDSHAKE auth alone', async () => {
    state.config = cronConfig({ machineTokenFormats: { cron: 'scoped' } });
    due(
      httpRow('POST:/v1/hooks/test-ext/sweep', {
        target_auth: CronJobTargetAuth.NONE,
        target_url: 'http://localhost:3031/v1/hooks/test-ext/sweep',
      }),
    );
    expect(await runDueCronJobs(10)).toMatchObject({ succeeded: 1 });
    expect(mockFetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });

  it('cron: scoped without api.machineTokens fails the run with a config message', async () => {
    state.config = cronConfig({
      machineTokens: undefined,
      machineTokenFormats: { cron: 'scoped' },
    });
    due(httpRow(CronEndpointScopes.LOOPBACK));
    expect(await runDueCronJobs(10, { cronEndpoints: REGISTERED })).toMatchObject({ failed: 1 });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(recordedError()).toMatch(/api\.machineTokens/);
  });

  it('a JOB row for CONVERTER_TASK fails under cron: scoped', async () => {
    state.config = cronConfig({ machineTokenFormats: { cron: 'scoped' } });
    due(jobRow({ job_type: 'CONVERTER_TASK' }));
    expect(await runDueCronJobs(10, { cronEndpoints: REGISTERED })).toMatchObject({ failed: 1 });
    expect(mockEnqueueAndDispatchJob).not.toHaveBeenCalled();
    expect(recordedError()).toBe(
      'A cron JOB row cannot start CONVERTER_TASK under cron: scoped (it needs a job token for a person)',
    );
  });

  it('a JOB row for PUBLISH or UNPUBLISH fails under cron: scoped', async () => {
    state.config = cronConfig({ machineTokenFormats: { cron: 'scoped' } });
    for (const jobType of ['PUBLISH', 'UNPUBLISH']) {
      vi.clearAllMocks();
      mockCronJobUpdate.mockResolvedValue({});
      due(jobRow({ job_type: jobType }));
      expect(await runDueCronJobs(10)).toMatchObject({ failed: 1 });
      expect(mockEnqueueAndDispatchJob).not.toHaveBeenCalled();
      expect(recordedError()).toMatch(new RegExp(`cannot start ${jobType} under cron: scoped`));
    }
  });

  it('a JOB row for an extension job type with a token profile fails under cron: scoped', async () => {
    state.config = cronConfig({ machineTokenFormats: { cron: 'scoped' } });
    const extensionJobs = [
      {
        jobType: 'TEST_WORKER',
        handler: vi.fn(),
        tokenProfile: {
          jobType: 'TEST_WORKER',
          client: 'test-worker',
          ttlSeconds: 600,
          renewable: false,
          details: (job: { id: string }) => [{ type: 'job', id: job.id, actions: ['update'] }],
        },
      },
    ] as any;
    due(jobRow({ job_type: 'TEST_WORKER' }));
    expect(await runDueCronJobs(10, { extensionJobs })).toMatchObject({ failed: 1 });
    expect(mockEnqueueAndDispatchJob).not.toHaveBeenCalled();
  });

  it('a JOB row for an in-process job type still runs under cron: scoped', async () => {
    state.config = cronConfig({ machineTokenFormats: { cron: 'scoped' } });
    due(jobRow({ job_type: 'LOOPBACK' }));
    expect(await runDueCronJobs(10)).toMatchObject({ succeeded: 1 });
    expect(mockEnqueueAndDispatchJob).toHaveBeenCalledWith(
      expect.objectContaining({ job_type: 'LOOPBACK', invoked_by_id: 'svc-account' }),
    );
  });

  it('a JOB row for CONVERTER_TASK still runs under cron: legacy (today)', async () => {
    due(jobRow({ job_type: 'CONVERTER_TASK' }));
    expect(await runDueCronJobs(10)).toMatchObject({ succeeded: 1 });
    expect(mockEnqueueAndDispatchJob).toHaveBeenCalledOnce();
  });

  it('runCronJobNow applies the same rules under cron: scoped', async () => {
    state.config = cronConfig({ machineTokenFormats: { cron: 'scoped' } });
    mockClaimQueryRaw.mockResolvedValue([httpRow('POST:/v1/hooks/test-ext/sweep')]);
    await expect(runCronJobNow('cron-http', { cronEndpoints: REGISTERED })).rejects.toThrow(
      'Cron endpoint POST:/v1/hooks/test-ext/sweep is not registered',
    );
    expect(mockFetch).not.toHaveBeenCalled();

    mockClaimQueryRaw.mockResolvedValue([httpRow(CronEndpointScopes.LOOPBACK)]);
    await runCronJobNow('cron-http', { cronEndpoints: REGISTERED });
    expect(headerOf(sentBearer()).typ).toBe('scms-cron+jwt');
  });
});
