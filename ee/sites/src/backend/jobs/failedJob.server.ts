import { z } from 'zod';
import { DOI_DEPOSIT_STATUS } from '@curvenote/scms-core';
import type { Context, CreateJob } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';
import { getPrismaClient, lastJobMessage } from '@curvenote/scms-server';
import type { DoiDeps } from '../doi/types.js';
import { failDeposit } from '../registration/result.server.js';
import { complete, completeFailedAttempt, loadDeposit } from './handler.server.js';

const PayloadSchema = z.object({
  depositId: z.string().min(1),
  failedJobId: z.string().min(1),
});

export type DepositFailPayload = z.output<typeof PayloadSchema>;

const FAILED_FOR_GOOD: readonly JobStatus[] = [JobStatus.FAILED, JobStatus.CANCELLED];

async function loadFailedJob(prisma: DoiDeps['prisma'], jobId: string) {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: { status: true, messages: true },
  });
  if (job === null || !FAILED_FOR_GOOD.includes(job.status)) {
    return null;
  }
  return job;
}

/**
 * Runs when a deposit or poll job fails for good, as its failure dependent. Only the attempt's
 * current job (`DoiDeposit.job_id`) fails it, and only once that job has failed: an older job
 * failing after it scheduled the next one leaves the attempt to that one, and `POST /v1/jobs`
 * can create this job for any deposit. A QUEUED attempt is already at Crossref and may still be
 * registered, so it fails as unconfirmed.
 */
export async function doiDepositFailHandler(ctx: Context, data: CreateJob) {
  const { depositId, failedJobId } = PayloadSchema.parse(data.payload);
  const prisma = await getPrismaClient();
  const row = await loadDeposit(prisma, depositId);
  if (!row || row.job_id !== failedJobId) {
    return complete(
      data.id,
      `deposit ${depositId}: ${failedJobId} is not its current job, left alone`,
    );
  }
  const failedJob = await loadFailedJob(prisma, failedJobId);
  if (!failedJob) {
    return complete(data.id, `deposit ${depositId}: ${failedJobId} has not failed, left alone`);
  }
  await failDeposit(prisma, {
    deposit: row,
    error: row.status === DOI_DEPOSIT_STATUS.QUEUED ? 'result_unconfirmed' : 'internal_error',
    userId: ctx.$config.api.submissionsServiceAccount.id,
    config: ctx.$config,
  });
  let failed = `${failedJobId} failed`;
  const cause = lastJobMessage(failedJob.messages);
  if (cause) {
    failed = `${failed} (${cause})`;
  }
  return completeFailedAttempt(data.id, { depositId: row.id, reason: failed });
}
