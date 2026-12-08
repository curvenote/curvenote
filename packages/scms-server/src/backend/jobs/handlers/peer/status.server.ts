import type { CreateJob } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';
import { z } from 'zod';
import type { Context } from '../../../context.server.js';
import { getPrismaClient } from '../../../prisma.server.js';
import { takeStatusText } from '../../../peer/statusText.server.js';
import { cancelSubmissionVersionTransitionOnJobFailure } from '../cancelSubmissionVersionTransition.server.js';
import { dbUpdateJob } from '../db.server.js';
import { jobReceiver, NO_RECEIVER } from './receiver.server.js';
import { scheduleDeliveryAfterJob } from './afterJob.server.js';

const PayloadSchema = z.looseObject({ submission_version_id: z.string().min(1) });

type StatusJob = { ctx: Context; submissionVersionId: string; actorId?: string };

function storedTransitionName(transition: unknown): string | null {
  const name = (transition as { name?: unknown } | null)?.name;
  if (typeof name !== 'string') {
    return null;
  }
  return name;
}

async function takeSavedText(submissionVersionId: string, metadata: unknown) {
  if ((metadata as { statusText?: unknown } | null)?.statusText === undefined) {
    return null;
  }
  const text = await takeStatusText(submissionVersionId);
  return text;
}

async function statusRefusal(job: StatusJob): Promise<string | null> {
  const prisma = await getPrismaClient();
  const version = await prisma.submissionVersion.findUniqueOrThrow({
    where: { id: job.submissionVersionId },
    select: { transition: true, metadata: true },
  });
  const text = await takeSavedText(job.submissionVersionId, version.metadata);
  const name = storedTransitionName(version.transition);
  if (!name) {
    return 'No status change is in progress';
  }
  const received = await prisma.peerReceivedVersion.findUnique({
    where: { submission_version_id: job.submissionVersionId },
    select: { received_submission_id: true },
  });
  if (!received) {
    return 'The submission version was not received from a partner';
  }
  const receiver = await jobReceiver(job.ctx, job.actorId);
  if (!receiver) {
    return NO_RECEIVER;
  }
  const outcome = await receiver.transition({
    bId: received.received_submission_id,
    transition: name,
    ...(text?.transition === name ? { data: text.fields } : {}),
  });
  if (outcome.ok) {
    return null;
  }
  return outcome.issues.join('; ');
}

async function safeRefusal(job: StatusJob): Promise<string | null> {
  try {
    const refusal = await statusRefusal(job);
    return refusal;
  } catch (error) {
    console.error('[peerStatus] status change failed', {
      submission_version_id: job.submissionVersionId,
      error,
    });
    if (error instanceof Error) {
      return error.message;
    }
    return String(error);
  }
}

async function failStatus(job: StatusJob, data: CreateJob, refusal: string) {
  await cancelSubmissionVersionTransitionOnJobFailure({
    submission_version_id: job.submissionVersionId,
    job_id: data.id,
    user_id: job.actorId ?? job.ctx.$config.api.submissionsServiceAccount.id,
    error: refusal,
    job_type: data.job_type,
  });
  return dbUpdateJob(data.id, { status: JobStatus.FAILED, message: refusal });
}

export async function peerStatusHandler(ctx: Context, data: CreateJob) {
  try {
    const { submission_version_id } = PayloadSchema.parse(data.payload);
    const job = { ctx, submissionVersionId: submission_version_id, actorId: data.invoked_by_id };
    const refusal = await safeRefusal(job);
    if (refusal) {
      const failed = await failStatus(job, data, refusal);
      return failed;
    }
    const done = await dbUpdateJob(data.id, {
      status: JobStatus.COMPLETED,
      message: 'Status changed',
    });
    return done;
  } finally {
    await scheduleDeliveryAfterJob();
  }
}
