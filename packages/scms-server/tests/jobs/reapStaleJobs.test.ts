/* eslint-disable import/no-extraneous-dependencies */
/**
 * The stale job reaper. A RUNNING job of a listed type with no update for longer than its
 * threshold is failed and its job tokens revoked in one conditional write, whose WHERE repeats the
 * staleness cutoff, so a job updated after the scan is never touched. Then the same tail as a
 * transport failure runs (cleanup job, dependents, converter activity). Off by default, nothing
 * listed by default, and dry-run writes nothing.
 *
 * Prisma and the tail are mocked (as tests/jobs/updateJob.test.ts does); `now` is fixed.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import { KnownJobTypes } from '@curvenote/scms-core';
import {
  caught,
  jobRow,
  machine,
  memoryJobLookup,
  serializeArgs,
  testConfig,
} from '../../src/testing/index.js';

const db = vi.hoisted(() => ({
  findMany: vi.fn(),
  updateMany: vi.fn(),
  findUnique: vi.fn(),
  enqueueJobFailedDefault: vi.fn(),
  onJobTerminal: vi.fn(),
  recordConverterTaskTerminalActivity: vi.fn(),
  dbUpdateJob: vi.fn(),
}));

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    job: { findMany: db.findMany, updateMany: db.updateMany, findUnique: db.findUnique },
  })),
}));
vi.mock('../../src/backend/jobs/enqueue/enqueueJobFailedDefault.server.js', () => ({
  enqueueJobFailedDefault: (...args: unknown[]) => db.enqueueJobFailedDefault(...args),
}));
vi.mock('../../src/backend/jobs/run/onJobTerminal.server.js', () => ({
  onJobTerminal: (...args: unknown[]) => db.onJobTerminal(...args),
}));
vi.mock('../../src/backend/loaders/jobs/recordConverterTaskTerminalActivity.server.js', () => ({
  recordConverterTaskTerminalActivity: (...args: unknown[]) =>
    db.recordConverterTaskTerminalActivity(...args),
}));
vi.mock('../../src/backend/jobs/handlers/db.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbUpdateJob: (...args: unknown[]) => db.dbUpdateJob(...args),
}));

const { jobReaperConfig, reapStaleJobs, MIN_REAPER_THRESHOLD_MINUTES } =
  await import('../../src/backend/jobs/reaper/index.js');
const { reapStaleJobsHandler } =
  await import('../../src/backend/jobs/handlers/reap-stale-jobs.server.js');
const { coreHandlers } = await import('../../src/backend/jobs/handlers/index.js');
const { IN_PROCESS_CORE_JOB_TYPES } = await import('../../src/backend/jobs/profiles/core.js');
const { CLI_TRACKED_JOB_TYPES } =
  await import('../../src/backend/jobs/enqueue/enqueueAndDispatchJob.server.js');
const { cronJobNeedsAPerson, checkCronJobTarget, CORE_CRON_ENDPOINTS } =
  await import('../../src/backend/cron/endpoints.js');

const NOW = new Date('2026-11-15T12:00:00.000Z');
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();
/** A job type of an extension's that is never listed: made up, as every test here names. */
const UNLISTED = 'TEST_SITE_REVIEW';

function config(jobReaper: Record<string, unknown> | undefined) {
  return testConfig({ api: { jobReaper } as any });
}

const on = (thresholdsMinutes: Record<string, number>, extra: Record<string, unknown> = {}) =>
  config({ mode: 'on', thresholdsMinutes, ...extra });

/** Candidate rows by job type, as findMany would return them (oldest first). */
let candidates: Record<string, { id: string; job_type: string; date_modified: string }[]> = {};

const spies: ReturnType<typeof vi.spyOn>[] = [];
const lines = () => spies.flatMap((spy) => spy.mock.calls.map(serializeArgs));

beforeEach(() => {
  candidates = {};
  for (const fn of Object.values(db)) fn.mockReset();
  db.findMany.mockImplementation(async ({ where, take }: any) =>
    (candidates[where.job_type] ?? []).slice(0, take),
  );
  db.updateMany.mockResolvedValue({ count: 1 });
  db.findUnique.mockImplementation(async ({ where }: any) => ({
    id: where.id,
    job_type: Object.values(candidates)
      .flat()
      .find((row) => row.id === where.id)?.job_type,
    status: JobStatus.FAILED,
    payload: { note: 'secret-payload-marker' },
    results: { note: 'secret-results-marker' },
    messages: ['secret-message-marker'],
    token_version: 2,
  }));
  db.enqueueJobFailedDefault.mockResolvedValue(undefined);
  db.onJobTerminal.mockResolvedValue(undefined);
  db.recordConverterTaskTerminalActivity.mockResolvedValue(undefined);
  db.dbUpdateJob.mockImplementation(async (id: string, data: unknown) => ({ id, data }));
  spies.push(
    vi.spyOn(console, 'log').mockImplementation(() => {}),
    vi.spyOn(console, 'warn').mockImplementation(() => {}),
    vi.spyOn(console, 'error').mockImplementation(() => {}),
  );
});

afterEach(() => {
  while (spies.length) spies.pop()!.mockRestore();
});

const prismaCalls = () =>
  db.findMany.mock.calls.length + db.updateMany.mock.calls.length + db.findUnique.mock.calls.length;

describe('reapStaleJobs: what it reads', () => {
  test('mode off: no query, no write, summary mode off', async () => {
    candidates = {
      CONVERTER_TASK: [{ id: 'j1', job_type: 'CONVERTER_TASK', date_modified: minutesAgo(600) }],
    };
    for (const cfg of [
      config(undefined),
      config({ mode: 'off', thresholdsMinutes: { CONVERTER_TASK: 60 } }),
    ]) {
      const summary = await reapStaleJobs({ config: cfg, now: NOW });
      expect(summary).toEqual({
        mode: 'off',
        scanned: 0,
        reaped: [],
        reaped_count: 0,
        skipped_recent: 0,
        errors: 0,
      });
    }
    expect(prismaCalls()).toBe(0);
    expect(db.enqueueJobFailedDefault).not.toHaveBeenCalled();
  });

  test('no thresholds: no query', async () => {
    const summary = await reapStaleJobs({ config: config({ mode: 'on' }), now: NOW });
    expect(summary).toMatchObject({ mode: 'on', scanned: 0, reaped_count: 0 });
    expect(prismaCalls()).toBe(0);
  });

  test('selects only RUNNING jobs of listed types older than their cutoff, oldest first', async () => {
    await reapStaleJobs({ config: on({ CONVERTER_TASK: 60, CHECK: 180 }), now: NOW });
    const queries = db.findMany.mock.calls.map(([args]) => args);
    expect(queries).toHaveLength(2);
    const byType = Object.fromEntries(queries.map((q: any) => [q.where.job_type, q]));
    expect(byType.CONVERTER_TASK).toEqual({
      where: {
        status: JobStatus.RUNNING,
        job_type: 'CONVERTER_TASK',
        date_modified: { lt: minutesAgo(60) },
      },
      orderBy: { date_modified: 'asc' },
      take: 100,
      select: { id: true, job_type: true, date_modified: true },
    });
    expect(byType.CHECK.where).toEqual({
      status: JobStatus.RUNNING,
      job_type: 'CHECK',
      date_modified: { lt: minutesAgo(180) },
    });
  });

  test('a type with no threshold is never selected', async () => {
    candidates = {
      [UNLISTED]: [{ id: 'j1', job_type: UNLISTED, date_modified: minutesAgo(10_000) }],
    };
    const summary = await reapStaleJobs({ config: on({ CONVERTER_TASK: 60 }), now: NOW });
    expect(db.findMany.mock.calls.map(([args]) => args.where.job_type)).toEqual(['CONVERTER_TASK']);
    expect(summary.reaped_count).toBe(0);
    expect(db.updateMany).not.toHaveBeenCalled();
  });

  test('QUEUED, BLOCKED, SCHEDULED and final jobs are never selected', async () => {
    await reapStaleJobs({ config: on({ CONVERTER_TASK: 60, CHECK: 60 }), now: NOW });
    for (const [args] of db.findMany.mock.calls) {
      expect(args.where.status).toBe(JobStatus.RUNNING);
    }
  });
});

describe('reapStaleJobs: the conditional write', () => {
  beforeEach(() => {
    candidates = {
      CONVERTER_TASK: [
        { id: 'job-old', job_type: 'CONVERTER_TASK', date_modified: minutesAgo(185) },
      ],
    };
  });

  test('the write is conditional on status RUNNING and date_modified < cutoff', async () => {
    await reapStaleJobs({ config: on({ CONVERTER_TASK: 60 }), now: NOW });
    expect(db.updateMany).toHaveBeenCalledOnce();
    expect(db.updateMany.mock.calls[0][0].where).toEqual({
      id: 'job-old',
      status: JobStatus.RUNNING,
      date_modified: { lt: minutesAgo(60) },
    });
  });

  test('the write sets FAILED, pushes the reason message and increments token_version in one updateMany', async () => {
    const summary = await reapStaleJobs({ config: on({ CONVERTER_TASK: 60 }), now: NOW });
    expect(db.updateMany.mock.calls[0][0].data).toEqual({
      status: JobStatus.FAILED,
      date_modified: NOW.toISOString(),
      messages: { push: 'Timed out: no update for 185 min (stale job reaper)' },
      token_version: { increment: 1 },
    });
    expect(summary).toEqual({
      mode: 'on',
      scanned: 1,
      reaped: [{ id: 'job-old', job_type: 'CONVERTER_TASK', idle_minutes: 185 }],
      reaped_count: 1,
      skipped_recent: 0,
      errors: 0,
    });
  });

  test('a job updated after the scan (updateMany count 0) is skipped with no side effect', async () => {
    db.updateMany.mockResolvedValue({ count: 0 });
    const summary = await reapStaleJobs({ config: on({ CONVERTER_TASK: 60 }), now: NOW });
    expect(summary).toMatchObject({ scanned: 1, reaped_count: 0, skipped_recent: 1, errors: 0 });
    expect(summary.reaped).toEqual([]);
    expect(db.enqueueJobFailedDefault).not.toHaveBeenCalled();
    expect(db.onJobTerminal).not.toHaveBeenCalled();
    expect(db.recordConverterTaskTerminalActivity).not.toHaveBeenCalled();
  });

  test('after a write: JOB_FAILED_DEFAULT is enqueued with reason stale_running and source reaper', async () => {
    await reapStaleJobs({ config: on({ CONVERTER_TASK: 60 }), now: NOW });
    expect(db.enqueueJobFailedDefault).toHaveBeenCalledWith('job-old', {
      reason: 'stale_running',
      source: 'reaper',
      last_error: 'Timed out: no update for 185 min (stale job reaper)',
    });
  });

  test('after a write: onJobTerminal(id, FAILED, { skipFailedDefault: true })', async () => {
    await reapStaleJobs({ config: on({ CONVERTER_TASK: 60 }), now: NOW });
    expect(db.onJobTerminal).toHaveBeenCalledWith('job-old', JobStatus.FAILED, {
      skipFailedDefault: true,
    });
    // The cleanup job is enqueued before dependents are resolved, as handleTransportFailure does
    expect(db.enqueueJobFailedDefault.mock.invocationCallOrder[0]).toBeLessThan(
      db.onJobTerminal.mock.invocationCallOrder[0],
    );
  });

  test('a CONVERTER_TASK reap records its terminal activity', async () => {
    await reapStaleJobs({ config: on({ CONVERTER_TASK: 60 }), now: NOW });
    expect(db.findUnique).toHaveBeenCalledWith({ where: { id: 'job-old' } });
    expect(db.recordConverterTaskTerminalActivity).toHaveBeenCalledOnce();
    const [row, status] = db.recordConverterTaskTerminalActivity.mock.calls[0];
    expect(row).toMatchObject({ id: 'job-old', status: JobStatus.FAILED, token_version: 2 });
    expect(status).toBe(JobStatus.FAILED);
  });

  test("a reaped job's job token fails with ver (and, once FAILED, with status)", async () => {
    const token = await machine.jobToken({ id: 'job-old', type: 'CONVERTER_TASK' });
    const keys = await machine.keys();
    const { verifyJobToken } = await import('../../src/backend/machine-tokens/index.js');
    // The row as the write left it: version 2 (the token is version 1) and FAILED
    expect(
      await verifyJobToken(token, keys, {
        jobs: memoryJobLookup([
          jobRow({ id: 'job-old', status: JobStatus.FAILED, token_version: 2 }),
        ]),
      }),
    ).toEqual({ ok: false, failure: 'status' });
    // Version alone would refuse it too
    expect(
      await verifyJobToken(token, keys, {
        jobs: memoryJobLookup([jobRow({ id: 'job-old', token_version: 2 })]),
      }),
    ).toEqual({ ok: false, failure: 'ver' });
  });
});

describe('reapStaleJobs: dry-run, caps and errors', () => {
  test('dry-run lists candidates and writes nothing', async () => {
    candidates = {
      CONVERTER_TASK: [
        { id: 'j1', job_type: 'CONVERTER_TASK', date_modified: minutesAgo(300) },
        { id: 'j2', job_type: 'CONVERTER_TASK', date_modified: minutesAgo(90) },
      ],
    };
    const summary = await reapStaleJobs({
      config: config({ mode: 'dry-run', thresholdsMinutes: { CONVERTER_TASK: 60 } }),
      now: NOW,
    });
    expect(summary).toEqual({
      mode: 'dry-run',
      scanned: 2,
      reaped: [
        { id: 'j1', job_type: 'CONVERTER_TASK', idle_minutes: 300 },
        { id: 'j2', job_type: 'CONVERTER_TASK', idle_minutes: 90 },
      ],
      reaped_count: 2,
      skipped_recent: 0,
      errors: 0,
    });
    expect(db.updateMany).not.toHaveBeenCalled();
    expect(db.enqueueJobFailedDefault).not.toHaveBeenCalled();
    expect(db.onJobTerminal).not.toHaveBeenCalled();
    expect(db.recordConverterTaskTerminalActivity).not.toHaveBeenCalled();
  });

  test('maxPerRun caps the batch across types', async () => {
    candidates = {
      CHECK: [
        { id: 'c1', job_type: 'CHECK', date_modified: minutesAgo(400) },
        { id: 'c2', job_type: 'CHECK', date_modified: minutesAgo(300) },
      ],
      CONVERTER_TASK: [
        { id: 't1', job_type: 'CONVERTER_TASK', date_modified: minutesAgo(400) },
        { id: 't2', job_type: 'CONVERTER_TASK', date_modified: minutesAgo(300) },
      ],
    };
    const summary = await reapStaleJobs({
      config: on({ CHECK: 60, CONVERTER_TASK: 60 }, { maxPerRun: 3 }),
      now: NOW,
    });
    const takes = db.findMany.mock.calls.map(([args]) => args.take);
    expect(takes).toEqual([3, 1]);
    expect(summary.scanned).toBe(3);
    expect(summary.reaped_count).toBe(3);
    expect(db.updateMany).toHaveBeenCalledTimes(3);
    // Once the cap is reached no further type is queried
    db.findMany.mockClear();
    await reapStaleJobs({
      config: on({ CHECK: 60, CONVERTER_TASK: 60 }, { maxPerRun: 2 }),
      now: NOW,
    });
    expect(db.findMany).toHaveBeenCalledOnce();
  });

  test('reaped lists at most 100 jobs; reaped_count counts all', async () => {
    candidates = {
      CHECK: Array.from({ length: 150 }, (_, i) => ({
        id: `c${i}`,
        job_type: 'CHECK',
        date_modified: minutesAgo(500 - i),
      })),
    };
    const summary = await reapStaleJobs({
      config: on({ CHECK: 60 }, { maxPerRun: 500 }),
      now: NOW,
    });
    expect(summary.reaped_count).toBe(150);
    expect(summary.reaped).toHaveLength(100);
  });

  test('one failing reap does not stop the batch', async () => {
    candidates = {
      CHECK: [
        { id: 'c1', job_type: 'CHECK', date_modified: minutesAgo(400) },
        { id: 'c2', job_type: 'CHECK', date_modified: minutesAgo(300) },
        { id: 'c3', job_type: 'CHECK', date_modified: minutesAgo(200) },
      ],
    };
    db.updateMany.mockImplementation(async ({ where }: any) => {
      if (where.id === 'c2') throw new Error('connection reset');
      return { count: 1 };
    });
    const summary = await reapStaleJobs({ config: on({ CHECK: 60 }), now: NOW });
    expect(summary).toMatchObject({ scanned: 3, reaped_count: 2, errors: 1 });
    expect(summary.reaped.map((job) => job.id)).toEqual(['c1', 'c3']);
    expect(
      lines().some((line) => line.includes('[job-reaper] reap failed') && line.includes('c2')),
    ).toBe(true);
  });

  test('a failing cleanup dispatch still resolves dependents and records activity; it is counted', async () => {
    candidates = {
      CONVERTER_TASK: [
        { id: 'job-old', job_type: 'CONVERTER_TASK', date_modified: minutesAgo(185) },
      ],
    };
    db.enqueueJobFailedDefault.mockRejectedValue(new Error('queue unavailable'));
    const summary = await reapStaleJobs({ config: on({ CONVERTER_TASK: 60 }), now: NOW });
    expect(summary).toMatchObject({ reaped_count: 1, errors: 1 });
    expect(db.onJobTerminal).toHaveBeenCalledWith('job-old', JobStatus.FAILED, {
      skipFailedDefault: true,
    });
    expect(db.recordConverterTaskTerminalActivity).toHaveBeenCalledOnce();
  });

  test('logs carry ids, types, counts; never payload, results or messages', async () => {
    candidates = {
      CONVERTER_TASK: [
        { id: 'job-old', job_type: 'CONVERTER_TASK', date_modified: minutesAgo(185) },
      ],
    };
    await reapStaleJobs({ config: on({ CONVERTER_TASK: 60 }), now: NOW });
    const logged = lines().join('\n');
    expect(logged).toContain('[job-reaper]');
    expect(logged).toContain('reaped_count');
    for (const marker of [
      'secret-payload-marker',
      'secret-results-marker',
      'secret-message-marker',
    ]) {
      expect(logged).not.toContain(marker);
    }
  });
});

describe('jobReaperConfig', () => {
  test('jobReaperConfig defaults: off, {}, 100', () => {
    for (const cfg of [config(undefined), config({}), testConfig({ api: undefined } as any)]) {
      expect(jobReaperConfig(cfg)).toEqual({ mode: 'off', thresholdsMinutes: {}, maxPerRun: 100 });
    }
    expect(MIN_REAPER_THRESHOLD_MINUTES).toBe(15);
  });

  test('jobReaperConfig refuses 14 minutes, 1.5, REAP_STALE_JOBS and JOB_FAILED_DEFAULT as keys', async () => {
    const cases: [Record<string, number>, string][] = [
      [{ CONVERTER_TASK: 14 }, 'api.jobReaper.thresholdsMinutes.CONVERTER_TASK'],
      [{ CONVERTER_TASK: 1.5 }, 'api.jobReaper.thresholdsMinutes.CONVERTER_TASK'],
      [{ REAP_STALE_JOBS: 60 }, 'api.jobReaper.thresholdsMinutes.REAP_STALE_JOBS'],
      [{ JOB_FAILED_DEFAULT: 60 }, 'api.jobReaper.thresholdsMinutes.JOB_FAILED_DEFAULT'],
    ];
    for (const [thresholdsMinutes, path] of cases) {
      const thrown = await caught(() => jobReaperConfig(on(thresholdsMinutes)));
      expect(thrown, path).toBeInstanceOf(Error);
      expect((thrown as Error).message).toContain(path);
    }
    // 15 is the floor, and allowed
    expect(jobReaperConfig(on({ CONVERTER_TASK: 15 })).thresholdsMinutes).toEqual({
      CONVERTER_TASK: 15,
    });
  });

  test('a maxPerRun outside 1 to 500 is refused naming its path', async () => {
    for (const maxPerRun of [0, 501, 2.5]) {
      const thrown = await caught(() => jobReaperConfig(on({}, { maxPerRun })));
      expect((thrown as Error).message).toContain('api.jobReaper.maxPerRun');
    }
  });
});

describe('the REAP_STALE_JOBS job', () => {
  test('reapStaleJobsHandler completes its own job with the summary in results', async () => {
    candidates = {
      CONVERTER_TASK: [
        { id: 'job-old', job_type: 'CONVERTER_TASK', date_modified: minutesAgo(185) },
      ],
    };
    const ctx = { $config: on({ CONVERTER_TASK: 60 }) } as any;
    await reapStaleJobsHandler(ctx, {
      id: 'reaper-job-1',
      job_type: KnownJobTypes.REAP_STALE_JOBS,
      payload: {},
    } as any);
    expect(db.dbUpdateJob).toHaveBeenCalledOnce();
    const [id, data] = db.dbUpdateJob.mock.calls[0];
    expect(id).toBe('reaper-job-1');
    expect(data.status).toBe(JobStatus.COMPLETED);
    expect(typeof data.message).toBe('string');
    expect(data.results).toMatchObject({
      mode: 'on',
      reaped_count: 1,
      skipped_recent: 0,
      errors: 0,
    });
  });

  test('with the reaper off the job completes and touches nothing', async () => {
    const ctx = { $config: config(undefined) } as any;
    await reapStaleJobsHandler(ctx, {
      id: 'reaper-job-2',
      job_type: KnownJobTypes.REAP_STALE_JOBS,
      payload: {},
    } as any);
    expect(prismaCalls()).toBe(0);
    expect(db.dbUpdateJob.mock.calls[0][1]).toMatchObject({
      status: JobStatus.COMPLETED,
      results: { mode: 'off', reaped_count: 0 },
    });
  });

  test('REAP_STALE_JOBS is in coreHandlers and in IN_PROCESS_CORE_JOB_TYPES; it is not creatable over POST /v1/jobs', () => {
    expect(KnownJobTypes.REAP_STALE_JOBS).toBe('REAP_STALE_JOBS');
    expect(coreHandlers[KnownJobTypes.REAP_STALE_JOBS]).toBe(reapStaleJobsHandler);
    expect(IN_PROCESS_CORE_JOB_TYPES).toContain(KnownJobTypes.REAP_STALE_JOBS);
    // POST /v1/jobs creates only the CLI-tracked types
    expect(CLI_TRACKED_JOB_TYPES.has(KnownJobTypes.REAP_STALE_JOBS)).toBe(false);
  });

  test('a cron JOB row may start REAP_STALE_JOBS under cron: scoped (no token profile, no person)', () => {
    expect(cronJobNeedsAPerson(KnownJobTypes.REAP_STALE_JOBS)).toBe(false);
    expect(
      checkCronJobTarget({ target_type: 'JOB', job_type: KnownJobTypes.REAP_STALE_JOBS } as any, {
        config: testConfig({ api: { machineTokenFormats: { cron: 'scoped' } } as any }),
        cronEndpoints: new Set(CORE_CRON_ENDPOINTS),
      }),
    ).toEqual({ ok: true });
  });
});
