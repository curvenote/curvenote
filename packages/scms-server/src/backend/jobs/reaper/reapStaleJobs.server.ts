/**
 * The stale job reaper. A worker that dies leaves its job RUNNING, and its job token
 * renewable, until someone PATCHes it. This fails RUNNING jobs of the job types listed in
 * `api.jobReaper.thresholdsMinutes` that have had no update (`date_modified`) for longer than their
 * type's threshold, and revokes their job tokens in the same UPDATE.
 *
 * The staleness cutoff is repeated in that UPDATE's WHERE, so a job updated after the scan (a
 * worker's late PATCH, a renewal) is never touched. A job type not listed is never read; QUEUED,
 * BLOCKED and SCHEDULED jobs are never read (the queue and the dependency chain own them).
 *
 * After a write the job gets the same tail as a transport failure (`handleTransportFailure`): the
 * JOB_FAILED_DEFAULT cleanup job, then its dependents (`onJobTerminal`, with the cleanup already
 * enqueued), then the converter's terminal activity. Extension `onJobPatch` hooks are not called:
 * the reaper is not a PATCH.
 *
 * Logs carry job ids, types and counts; never a payload, results or messages.
 */
import { formatDate } from '@curvenote/common';
import { JobStatus } from '@curvenote/scms-db';
import { getPrismaClient } from '../../prisma.server.js';
import { enqueueJobFailedDefault } from '../enqueue/enqueueJobFailedDefault.server.js';
import { onJobTerminal } from '../run/onJobTerminal.server.js';
import { recordConverterTaskTerminalActivity } from '../../loaders/jobs/recordConverterTaskTerminalActivity.server.js';
import { REAPER_SUMMARY_LIST_LIMIT, jobReaperConfig, type JobReaperMode } from './config.js';

export type ReapedJob = { id: string; job_type: string; idle_minutes: number };

export type ReapSummary = {
  mode: JobReaperMode;
  /** Candidates found by the scan. */
  scanned: number;
  /** At most 100 listed; the count is `reaped_count`. Under dry-run: what would be reaped. */
  reaped: ReapedJob[];
  reaped_count: number;
  /** Selected, then updated before the conditional write: left alone. */
  skipped_recent: number;
  errors: number;
};

/**
 * The one conditional write: FAILED, the reason message and `token_version + 1` (every job token
 * of the job stops verifying, as `bumpJobTokenVersion` does) in one UPDATE, only while the job is
 * still RUNNING and still not modified since `cutoffIso`. False when no row matched: the job was
 * updated (or finished) after the scan, and nothing was written.
 */
export async function reapIfStillStale(opts: {
  id: string;
  cutoffIso: string;
  message: string;
  now: Date;
}): Promise<boolean> {
  const prisma = await getPrismaClient();
  const { count } = await prisma.job.updateMany({
    where: { id: opts.id, status: JobStatus.RUNNING, date_modified: { lt: opts.cutoffIso } },
    data: {
      status: JobStatus.FAILED,
      date_modified: formatDate(opts.now),
      messages: { push: opts.message },
      token_version: { increment: 1 },
    },
  });
  return count > 0;
}

/**
 * The transport failure tail, for a job the reaper has just failed. Each step runs even when one
 * before it failed (a cleanup job that cannot be dispatched must not leave dependents BLOCKED);
 * the first error is rethrown once all have run.
 */
async function afterReap(id: string, message: string): Promise<void> {
  const steps: (() => Promise<void>)[] = [
    () =>
      enqueueJobFailedDefault(id, {
        reason: 'stale_running',
        source: 'reaper',
        last_error: message,
      }),
    // The cleanup job above already covers this failure's visibility job
    () => onJobTerminal(id, JobStatus.FAILED, { skipFailedDefault: true }),
    async () => {
      const prisma = await getPrismaClient();
      // updateMany returns only a count: the row as the write left it (a no-op for other types)
      const row = await prisma.job.findUnique({ where: { id } });
      if (row) await recordConverterTaskTerminalActivity(row, JobStatus.FAILED);
    },
  ];
  let first: unknown;
  for (const step of steps) {
    try {
      await step();
    } catch (err) {
      first ??= err;
    }
  }
  if (first !== undefined) throw first;
}

function emptySummary(mode: JobReaperMode): ReapSummary {
  return { mode, scanned: 0, reaped: [], reaped_count: 0, skipped_recent: 0, errors: 0 };
}

/**
 * One reaper run. `mode: off` reads nothing. Each listed type (in name order) is scanned oldest
 * first until `maxPerRun` candidates; `dry-run` returns them and writes nothing; `on` fails each
 * with `reapIfStillStale` and runs the transport failure tail. An error on one job is logged and
 * counted; the batch goes on.
 */
export async function reapStaleJobs(opts: { config: AppConfig; now?: Date }): Promise<ReapSummary> {
  const { mode, thresholdsMinutes, maxPerRun } = jobReaperConfig(opts.config);
  const summary = emptySummary(mode);
  if (mode === 'off') return summary;
  const types = Object.keys(thresholdsMinutes).sort();
  if (types.length === 0) return summary;

  const now = opts.now ?? new Date();
  const prisma = await getPrismaClient();
  const record = (job: ReapedJob) => {
    summary.reaped_count += 1;
    if (summary.reaped.length < REAPER_SUMMARY_LIST_LIMIT) summary.reaped.push(job);
  };

  for (const jobType of types) {
    const remaining = maxPerRun - summary.scanned;
    if (remaining <= 0) break;
    const cutoffIso = formatDate(new Date(now.getTime() - thresholdsMinutes[jobType] * 60_000));
    const candidates = await prisma.job.findMany({
      where: { status: JobStatus.RUNNING, job_type: jobType, date_modified: { lt: cutoffIso } },
      orderBy: { date_modified: 'asc' },
      take: remaining,
      select: { id: true, job_type: true, date_modified: true },
    });
    summary.scanned += candidates.length;

    for (const candidate of candidates) {
      const idle = Math.floor((now.getTime() - Date.parse(candidate.date_modified)) / 60_000);
      const job: ReapedJob = { id: candidate.id, job_type: candidate.job_type, idle_minutes: idle };
      if (mode === 'dry-run') {
        record(job);
        continue;
      }
      const message = `Timed out: no update for ${idle} min (stale job reaper)`;
      try {
        if (!(await reapIfStillStale({ id: candidate.id, cutoffIso, message, now }))) {
          summary.skipped_recent += 1;
          continue;
        }
        record(job);
        await afterReap(candidate.id, message);
      } catch (err) {
        summary.errors += 1;
        console.error('[job-reaper] reap failed', {
          job_id: candidate.id,
          job_type: candidate.job_type,
          error: err instanceof Error ? err.message : 'unknown',
        });
      }
    }
  }

  console.log('[job-reaper]', {
    mode,
    scanned: summary.scanned,
    reaped_count: summary.reaped_count,
    skipped_recent: summary.skipped_recent,
    errors: summary.errors,
  });
  return summary;
}
