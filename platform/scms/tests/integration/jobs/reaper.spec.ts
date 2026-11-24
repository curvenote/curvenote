/* eslint-disable import/no-extraneous-dependencies */
/**
 * Against the real test database (runs in `E2E · scms` after `prisma migrate deploy`):
 * the stale job reaper fails a RUNNING job with no update past its threshold, with the reason
 * message and its token version bumped in the same UPDATE, enqueues the cleanup job, and never
 * touches a job updated recently, including one updated after the scan. The migration seeds the
 * `stale-job-reaper` cron row disabled.
 */
import { afterAll, describe, expect, test } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';
import { getPrismaClient, reapIfStillStale, reapStaleJobs } from '@curvenote/scms-server';

const created: string[] = [];
const NOW = new Date();
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();
const CONFIG = {
  api: { jobReaper: { mode: 'on', thresholdsMinutes: { CONVERTER_TASK: 60 }, maxPerRun: 500 } },
} as unknown as AppConfig;

async function runningJob(dateModified: string) {
  const prisma = await getPrismaClient();
  const job = await prisma.job.create({
    data: {
      id: uuidv7(),
      date_created: dateModified,
      date_modified: dateModified,
      job_type: 'CONVERTER_TASK',
      status: JobStatus.RUNNING,
      payload: {},
      messages: [],
    },
  });
  created.push(job.id);
  return job;
}

afterAll(async () => {
  const prisma = await getPrismaClient();
  const cleanups = await prisma.job.findMany({
    where: { job_type: 'JOB_FAILED_DEFAULT' },
    select: { id: true, payload: true },
  });
  const ours = cleanups
    .filter((row) =>
      created.includes((row.payload as { failed_job_id?: string })?.failed_job_id ?? ''),
    )
    .map((row) => row.id);
  await prisma.job.deleteMany({ where: { id: { in: [...created, ...ours] } } });
});

describe('the stale job reaper on the real database', () => {
  test('fails the stale job (FAILED, reason message, token_version 2), enqueues its cleanup, leaves the recent one', async () => {
    const prisma = await getPrismaClient();
    const old = await runningJob(minutesAgo(180));
    const recent = await runningJob(minutesAgo(1));

    const summary = await reapStaleJobs({ config: CONFIG, now: NOW });
    expect(summary.reaped.map((job) => job.id)).toContain(old.id);
    expect(summary.reaped.map((job) => job.id)).not.toContain(recent.id);

    const reaped = await prisma.job.findUnique({ where: { id: old.id } });
    expect(reaped?.status).toBe(JobStatus.FAILED);
    expect(reaped?.token_version).toBe(2);
    expect(reaped?.messages.slice(-1)[0]).toBe(
      'Timed out: no update for 180 min (stale job reaper)',
    );
    expect(reaped?.date_modified).toBe(NOW.toISOString());

    const cleanups = await prisma.job.findMany({ where: { job_type: 'JOB_FAILED_DEFAULT' } });
    expect(
      cleanups.some((row) => (row.payload as { failed_job_id?: string })?.failed_job_id === old.id),
    ).toBe(true);

    const untouched = await prisma.job.findUnique({ where: { id: recent.id } });
    expect(untouched).toMatchObject({
      status: JobStatus.RUNNING,
      token_version: 1,
      date_modified: recent.date_modified,
      messages: [],
    });

    // A second run reaps neither again
    const again = await reapStaleJobs({ config: CONFIG, now: NOW });
    expect(again.reaped.map((job) => job.id)).not.toContain(old.id);
    expect(again.reaped.map((job) => job.id)).not.toContain(recent.id);
    expect((await prisma.job.findUnique({ where: { id: old.id } }))?.token_version).toBe(2);
  });

  test('a job updated after the scan is not touched: the cutoff is in the UPDATE itself', async () => {
    const prisma = await getPrismaClient();
    const job = await runningJob(minutesAgo(180));
    // The scan saw it stale; then the worker PATCHed it
    const updatedAt = new Date().toISOString();
    await prisma.job.update({ where: { id: job.id }, data: { date_modified: updatedAt } });

    const written = await reapIfStillStale({
      id: job.id,
      cutoffIso: minutesAgo(60),
      message: 'Timed out: no update for 180 min (stale job reaper)',
      now: NOW,
    });
    expect(written).toBe(false);
    expect(await prisma.job.findUnique({ where: { id: job.id } })).toMatchObject({
      status: JobStatus.RUNNING,
      token_version: 1,
      date_modified: updatedAt,
      messages: [],
    });
  });

  test('a QUEUED job past the threshold is never touched', async () => {
    const prisma = await getPrismaClient();
    const job = await runningJob(minutesAgo(180));
    await prisma.job.update({ where: { id: job.id }, data: { status: JobStatus.QUEUED } });
    const summary = await reapStaleJobs({ config: CONFIG, now: NOW });
    expect(summary.reaped.map((row) => row.id)).not.toContain(job.id);
    expect((await prisma.job.findUnique({ where: { id: job.id } }))?.status).toBe(JobStatus.QUEUED);
  });

  test('the stale-job-reaper cron row exists and is disabled', async () => {
    const prisma = await getPrismaClient();
    const row = await prisma.cronJob.findUnique({ where: { name: 'stale-job-reaper' } });
    expect(row).toMatchObject({
      id: 'builtin-stale-job-reaper',
      enabled: false,
      target_type: 'JOB',
      job_type: 'REAP_STALE_JOBS',
      next_run_at: null,
    });
  });
});
