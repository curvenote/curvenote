import { z } from 'zod';
import { JobStatus } from '@curvenote/scms-db';
import type { Prisma } from '@curvenote/scms-db';
import { dbUpdateJob } from '@curvenote/scms-server';
import type { DoiDeps } from '../doi/types.js';

const depositRowSelect = {
  id: true,
  status: true,
  file_name: true,
  xml_path: true,
  date_created: true,
  submission_version_id: true,
  job_id: true,
  registration: {
    select: {
      id: true,
      doi: true,
      status: true,
      submission_id: true,
      site_id: true,
    },
  },
} satisfies Prisma.DoiDepositSelect;

export type JobDepositRow = Prisma.DoiDepositGetPayload<{ select: typeof depositRowSelect }>;

export function loadDeposit(prisma: DoiDeps['prisma'], depositId: string) {
  return prisma.doiDeposit.findUnique({ where: { id: depositId }, select: depositRowSelect });
}

const PayloadSchema = z.object({
  depositId: z.string().min(1),
  siteId: z.string().min(1),
  attempt: z.number().int().min(1).default(1),
});

export type DoiJobPayload = z.output<typeof PayloadSchema>;

export function parsePayload(payload: unknown): DoiJobPayload {
  return PayloadSchema.parse(payload);
}

/** Handlers end through here: a message on the job row, a terminal status back to the runner. */
export function complete(jobId: string, message: string) {
  console.log('[doi-job]', jobId, message);
  return dbUpdateJob(jobId, { status: JobStatus.COMPLETED, message });
}

type FailedAttempt = { depositId: string; reason: string };

/** COMPLETED, not FAILED: a FAILED job would run DOI_DEPOSIT_FAIL on an attempt already settled. */
export function completeFailedAttempt(jobId: string, { depositId, reason }: FailedAttempt) {
  const message = `deposit ${depositId}: ${reason}; attempt failed`;
  console.error('[doi-job]', jobId, message);
  return dbUpdateJob(jobId, { status: JobStatus.COMPLETED, message });
}

type Rescheduled = { subject: string; reason: string; scheduledAt: string };

/** COMPLETED, not FAILED: the job it scheduled carries the attempt on. */
export function completeRescheduled(jobId: string, { subject, reason, scheduledAt }: Rescheduled) {
  const message = `${subject}: ${reason}; retrying at ${scheduledAt}`;
  console.error('[doi-job]', jobId, message);
  return dbUpdateJob(jobId, { status: JobStatus.COMPLETED, message });
}

export function fail(jobId: string, message: string) {
  console.error('[doi-job]', jobId, message);
  return dbUpdateJob(jobId, { status: JobStatus.FAILED, message });
}
