/* eslint-disable import/no-extraneous-dependencies */
/**
 * "final" is atomic. `PATCH /v1/jobs/:jobId` checks the job's status, then
 * writes; a job that turns COMPLETED, FAILED or CANCELLED between the two (a cancel, or a second
 * PATCH) must not be written, and its terminal side effects (`onJobTerminal`, which releases
 * dependents, and the extension's `onJobPatch`) must not run again. So the route's write is
 * conditional in the database: `jobs.update(..., condition)` writes only while the job's status is
 * not in `condition.notIn` (and, when given, is in `condition.in`: QUEUED or RUNNING for a job's
 * own handshake). No row written → 400 `Cannot update <STATUS> job`.
 *
 * The real `jobs.update` and `dbUpdateJob*` run against a small in-memory fake whose `job.update`
 * honours a `status` filter in `where`, as Postgres does for `UPDATE ... WHERE id = $1 AND status
 * NOT IN (...)`. `onJobTerminal`, `recordConverterTaskTerminalActivity` and `formatJobDTO` are
 * mocked.
 */
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { JobStatus, Prisma } from '@curvenote/scms-db';

type Row = Record<string, any>;

const db = vi.hoisted(() => ({
  jobs: new Map<string, Row>(),
  /** Runs inside `job.update`, before the row is matched: a concurrent change lands here. */
  beforeWrite: undefined as undefined | ((id: string) => void),
}));

const onJobTerminal = vi.hoisted(() => vi.fn(async () => undefined));
const recordConverterTaskTerminalActivity = vi.hoisted(() => vi.fn(async () => undefined));

/** One event-loop turn, as a database round trip would take. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function statusMatches(status: string, filter: Row | string | undefined) {
  if (filter === undefined) return true;
  if (typeof filter === 'string') return status === filter;
  if (filter.notIn && filter.notIn.includes(status)) return false;
  if (filter.in && !filter.in.includes(status)) return false;
  return true;
}

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    job: {
      findUnique: vi.fn(async ({ where, select }: { where: Row; select?: Row }) => {
        await tick();
        const row = db.jobs.get(where.id);
        if (!row) return null;
        if (!select) return { ...row };
        return Object.fromEntries(Object.keys(select).map((key) => [key, row[key]]));
      }),
      update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        await tick();
        db.beforeWrite?.(where.id);
        const row = db.jobs.get(where.id);
        if (!row || !statusMatches(row.status, where.status)) {
          throw new Prisma.PrismaClientKnownRequestError('Record to update not found.', {
            code: 'P2025',
            clientVersion: 'test',
          });
        }
        if (data.status !== undefined) row.status = data.status;
        if (data.results !== undefined) row.results = data.results;
        if (data.messages?.push) row.messages = [...row.messages, data.messages.push];
        if (data.date_modified !== undefined) row.date_modified = data.date_modified;
        return { ...row };
      }),
    },
  })),
}));
vi.mock('../../src/backend/jobs/run/onJobTerminal.server.js', () => ({ onJobTerminal }));
vi.mock('../../src/backend/loaders/jobs/recordConverterTaskTerminalActivity.server.js', () => ({
  recordConverterTaskTerminalActivity,
}));
vi.mock('../../src/backend/loaders/jobs/get.server.js', () => ({
  formatJobDTO: vi.fn((_ctx: unknown, row: Row) => ({ id: row.id, status: row.status })),
}));

import updateJob from '../../src/backend/loaders/jobs/update.server.js';
import { dbUpdateJob } from '../../src/backend/jobs/handlers/db.server.js';

const FINAL = [JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.CANCELLED];
const USER_CONDITION = { notIn: FINAL };
const HANDSHAKE_CONDITION = { notIn: FINAL, in: [JobStatus.QUEUED, JobStatus.RUNNING] };

function addJob(id: string, status: JobStatus, job_type = 'CLI_CHECK') {
  db.jobs.set(id, {
    id,
    job_type,
    status,
    payload: {},
    results: {},
    messages: [],
    invoked_by_id: 'owner',
    date_created: '2026-11-13T00:00:00.000Z',
    date_modified: '2026-11-13T00:00:00.000Z',
  });
}

async function outcome(promise: Promise<unknown>) {
  try {
    await promise;
    return { status: 200 };
  } catch (err) {
    if (err instanceof Response) return { status: err.status, statusText: err.statusText };
    throw err;
  }
}

const onJobPatch = vi.fn(async () => undefined);
const extensionJobs = [{ jobType: 'CLI_CHECK', handler: vi.fn() as never, onJobPatch }];

beforeEach(() => {
  db.jobs.clear();
  db.beforeWrite = undefined;
  onJobTerminal.mockClear();
  recordConverterTaskTerminalActivity.mockClear();
  onJobPatch.mockClear();
});

describe('jobs.update with a condition (PATCH /v1/jobs/:jobId)', () => {
  test('writes while the job is not final, and runs the terminal side effects once', async () => {
    addJob('job-1', JobStatus.RUNNING);
    const result = await outcome(
      updateJob(
        {} as never,
        'job-1',
        { status: JobStatus.COMPLETED },
        extensionJobs,
        USER_CONDITION,
      ),
    );
    expect(result.status).toBe(200);
    expect(db.jobs.get('job-1')?.status).toBe(JobStatus.COMPLETED);
    expect(onJobTerminal).toHaveBeenCalledOnce();
    expect(onJobPatch).toHaveBeenCalledOnce();
  });

  test('a job cancelled between the route’s check and the write is not written: 400 "Cannot update CANCELLED job", no onJobTerminal, no onJobPatch', async () => {
    addJob('job-1', JobStatus.RUNNING);
    db.beforeWrite = (id) => {
      db.jobs.get(id)!.status = JobStatus.CANCELLED;
    };
    const result = await outcome(
      updateJob(
        {} as never,
        'job-1',
        { status: JobStatus.COMPLETED, results: { late: true } },
        extensionJobs,
        USER_CONDITION,
      ),
    );
    expect(result).toEqual({ status: 400, statusText: 'Cannot update CANCELLED job' });
    expect(db.jobs.get('job-1')).toMatchObject({ status: JobStatus.CANCELLED, results: {} });
    expect(onJobTerminal).not.toHaveBeenCalled();
    expect(recordConverterTaskTerminalActivity).not.toHaveBeenCalled();
    expect(onJobPatch).not.toHaveBeenCalled();
  });

  test('two terminal PATCHes at once: exactly one is written and runs onJobTerminal; the other is 400', async () => {
    addJob('job-1', JobStatus.RUNNING);
    const results = await Promise.all([
      outcome(
        updateJob(
          {} as never,
          'job-1',
          { status: JobStatus.COMPLETED },
          extensionJobs,
          USER_CONDITION,
        ),
      ),
      outcome(
        updateJob(
          {} as never,
          'job-1',
          { status: JobStatus.FAILED },
          extensionJobs,
          USER_CONDITION,
        ),
      ),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(onJobTerminal).toHaveBeenCalledOnce();
    expect(recordConverterTaskTerminalActivity).toHaveBeenCalledOnce();
    expect(onJobPatch).toHaveBeenCalledOnce();
    const written = results[0].status === 200 ? JobStatus.COMPLETED : JobStatus.FAILED;
    expect(db.jobs.get('job-1')?.status).toBe(written);
    expect(results.find((r) => r.status === 400)?.statusText).toBe(`Cannot update ${written} job`);
  });

  test.each([JobStatus.SCHEDULED, JobStatus.BLOCKED])(
    'a handshake’s write needs QUEUED or RUNNING at write time: a job moved to %s meanwhile is 400',
    async (status) => {
      addJob('job-1', JobStatus.RUNNING, 'CONVERTER_TASK');
      db.beforeWrite = (id) => {
        db.jobs.get(id)!.status = status;
      };
      const result = await outcome(
        updateJob({} as never, 'job-1', { status: JobStatus.COMPLETED }, [], HANDSHAKE_CONDITION),
      );
      expect(result).toEqual({ status: 400, statusText: `Cannot update ${status} job` });
      expect(db.jobs.get('job-1')?.status).toBe(status);
      expect(onJobTerminal).not.toHaveBeenCalled();
    },
  );

  test('a handshake still writes a QUEUED or RUNNING job', async () => {
    for (const status of [JobStatus.QUEUED, JobStatus.RUNNING]) {
      addJob(`job-${status}`, status, 'CONVERTER_TASK');
      const result = await outcome(
        updateJob(
          {} as never,
          `job-${status}`,
          { status: JobStatus.COMPLETED },
          [],
          HANDSHAKE_CONDITION,
        ),
      );
      expect(result.status, status).toBe(200);
    }
  });

  test('a job deleted between the check and the write is 404', async () => {
    addJob('job-1', JobStatus.RUNNING);
    db.beforeWrite = (id) => {
      db.jobs.delete(id);
    };
    const result = await outcome(
      updateJob({} as never, 'job-1', { status: JobStatus.RUNNING }, [], USER_CONDITION),
    );
    expect(result.status).toBe(404);
  });
});

describe('other callers keep their semantics', () => {
  test('jobs.update without a condition writes whatever the status (as before)', async () => {
    addJob('job-1', JobStatus.COMPLETED);
    const result = await outcome(updateJob({} as never, 'job-1', { status: JobStatus.FAILED }));
    expect(result.status).toBe(200);
    expect(db.jobs.get('job-1')?.status).toBe(JobStatus.FAILED);
    // The job was already terminal, so its terminal side effects do not run again (as before)
    expect(onJobTerminal).not.toHaveBeenCalled();
  });

  test('dbUpdateJob (the queue, the job handlers and extensions) is unconditional', async () => {
    addJob('job-1', JobStatus.CANCELLED, 'CONVERTER_TASK');
    const row = await dbUpdateJob('job-1', { status: JobStatus.FAILED, message: 'cleanup' });
    expect(row.status).toBe(JobStatus.FAILED);
    expect(db.jobs.get('job-1')?.messages).toEqual(['cleanup']);
  });
});
