import { JobStatus } from '@curvenote/scms-db';
import type { CreateJob } from '@curvenote/scms-core/server';
import type { Context } from '../../context.server.js';
import { reapStaleJobs } from '../reaper/reapStaleJobs.server.js';
import { dbUpdateJob } from './db.server.js';

/**
 * REAP_STALE_JOBS, started by the built-in cron row `stale-job-reaper` (seeded
 * disabled). Runs one reaper pass with the app config, then completes its own job with the
 * summary in `results`: each run leaves one job row as its audit trail. While `api.jobReaper.mode`
 * is off it reads nothing and completes with an empty summary.
 */
export async function reapStaleJobsHandler(ctx: Context, data: CreateJob) {
  const summary = await reapStaleJobs({ config: ctx.$config });
  const message =
    summary.mode === 'off'
      ? 'Stale job reaper is off (api.jobReaper.mode)'
      : `Stale job reaper (${summary.mode}): ${summary.reaped_count} reaped, ${summary.skipped_recent} skipped as recently updated, ${summary.errors} errors`;
  return dbUpdateJob(data.id, {
    status: JobStatus.COMPLETED,
    message,
    results: summary,
  });
}
