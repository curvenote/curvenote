/**
 * `touchRunningJob`: a worker that only renews (or exchanges) its
 * token writes nothing to its job, so the stale job reaper would take it for dead. This moves a
 * RUNNING job's `date_modified`, the reaper's measure of activity.
 */
import { formatDate } from '@curvenote/common';
import { JobStatus } from '@curvenote/scms-db';
import { getPrismaClient } from '../../prisma.server.js';

/**
 * `updateMany({ where: { id, status: RUNNING }, data: { date_modified } })`: a job in any other
 * status is left as it is. Never throws (logs the job id).
 */
export async function touchRunningJob(jobId: string): Promise<void> {
  try {
    const prisma = await getPrismaClient();
    await prisma.job.updateMany({
      where: { id: jobId, status: JobStatus.RUNNING },
      data: { date_modified: formatDate() },
    });
  } catch (err) {
    console.error('[touchRunningJob] failed', {
      job_id: jobId,
      error: err instanceof Error ? err.message : 'unknown',
    });
  }
}
