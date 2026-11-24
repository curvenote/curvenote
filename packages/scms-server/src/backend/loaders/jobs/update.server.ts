import type { Context } from '../../context.server.js';
import { formatJobDTO } from './get.server.js';
import { error404, httpError } from '@curvenote/scms-core/server';
import type { JobRegistration, UpdateJob } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';
import {
  dbUpdateJob,
  dbUpdateJobIfStatus,
  type JobStatusCondition,
} from '../../jobs/handlers/db.server.js';
import { onJobTerminal } from '../../jobs/run/onJobTerminal.server.js';
import { getPrismaClient } from '../../prisma.server.js';
import { recordConverterTaskTerminalActivity } from './recordConverterTaskTerminalActivity.server.js';

type TerminalStatus =
  typeof JobStatus.COMPLETED | typeof JobStatus.FAILED | typeof JobStatus.CANCELLED;

function isTerminalStatus(status: string): status is TerminalStatus {
  return (
    status === JobStatus.COMPLETED || status === JobStatus.FAILED || status === JobStatus.CANCELLED
  );
}

/**
 * Updates a job, then runs its terminal side effects (`onJobTerminal`) when it has just become
 * COMPLETED, FAILED or CANCELLED, and the extension's `onJobPatch`.
 *
 * With `condition`, the job is written only while its status meets it, checked in the same UPDATE
 * (`dbUpdateJobIfStatus`). When it no longer does (another request finished or cancelled the job
 * after the caller's own check), nothing is written, nothing else runs, and this throws 400
 * `Cannot update <STATUS> job`.
 */
export default async function (
  ctx: Context,
  jobId: string,
  data: UpdateJob,
  extensionJobs?: JobRegistration[],
  condition?: JobStatusCondition,
) {
  const prisma = await getPrismaClient();
  const prior = await prisma.job.findUnique({
    where: { id: jobId },
    select: { status: true },
  });
  if (!prior) throw error404();

  const dbo = condition
    ? await dbUpdateJobIfStatus(jobId, data, condition)
    : await dbUpdateJob(jobId, data);
  if (!dbo) {
    const current = await prisma.job.findUnique({
      where: { id: jobId },
      select: { status: true },
    });
    if (!current) throw error404();
    throw httpError(400, `Cannot update ${current.status} job`);
  }

  // Core terminal side effects must run before extension hooks so a throwing
  // onJobPatch cannot permanently skip dependent promotion / converter activity.
  if (isTerminalStatus(dbo.status) && !isTerminalStatus(prior.status)) {
    await onJobTerminal(jobId, dbo.status);
    await recordConverterTaskTerminalActivity(dbo, dbo.status);
  }

  const registration = (extensionJobs ?? []).find((j) => j.jobType === dbo.job_type);
  if (registration?.onJobPatch) {
    try {
      await registration.onJobPatch({
        ctx,
        job: {
          id: dbo.id,
          job_type: dbo.job_type,
          status: dbo.status,
          payload: dbo.payload,
          results: dbo.results,
          messages: dbo.messages,
          invoked_by_id: dbo.invoked_by_id,
        },
        priorStatus: prior.status,
        update: data,
      });
    } catch (err) {
      console.error('[jobs.update] onJobPatch failed', {
        jobId,
        job_type: dbo.job_type,
        err,
      });
      throw err;
    }
  }

  return formatJobDTO(ctx, dbo);
}
