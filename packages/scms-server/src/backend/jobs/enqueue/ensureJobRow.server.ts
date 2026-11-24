import { JobTriggerOn, Prisma } from '@curvenote/scms-db';
import type { JobStatus, PrismaClient } from '@curvenote/scms-db';
import type { JobTriggerOn as JobTriggerOnType } from '@curvenote/scms-core';
import { formatDate } from '@curvenote/common';
import { httpError } from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../prisma.server.js';

export type EnsureJobRowParams = {
  job_id: string;
  job_type: string;
  payload: Record<string, unknown>;
  invoked_by_id?: string;
  activity_type?: string;
  depends_on_job_id?: string;
  trigger_on?: JobTriggerOnType;
  results?: Record<string, unknown>;
  scheduled_at?: string;
};

function toPrismaTriggerOn(triggerOn?: JobTriggerOnType): JobTriggerOn | undefined {
  if (triggerOn === 'success') return JobTriggerOn.SUCCESS;
  if (triggerOn === 'failure') return JobTriggerOn.FAILURE;
  return undefined;
}

export type EnsureJobRowOptions = {
  /**
   * `'return'` (default): an existing row with this id is returned unchanged (idempotent insert
   * for internal retries). `'reject'`: an existing row, or a concurrent insert of the same id
   * (Prisma P2002), is a 409 and nothing is written.
   */
  onExisting?: 'return' | 'reject';
};

function jobIdExists() {
  return httpError(409, 'Job id already exists');
}

export async function ensureJobRow(
  params: EnsureJobRowParams,
  status: Extract<JobStatus, 'QUEUED' | 'BLOCKED' | 'SCHEDULED'>,
  prismaClient?: PrismaClient | Prisma.TransactionClient,
  opts: EnsureJobRowOptions = {},
) {
  const reject = opts.onExisting === 'reject';
  const prisma = prismaClient ?? (await getPrismaClient());
  const existing = await prisma.job.findUnique({ where: { id: params.job_id } });
  if (existing) {
    if (reject) throw jobIdExists();
    console.log('[ensureJobRow] row already exists, skipping insert (idempotent)', {
      job_id: params.job_id,
      job_type: params.job_type,
      status: existing.status,
    });
    return existing;
  }

  const date_created = formatDate();
  try {
    return await prisma.job.create({
      data: {
        id: params.job_id,
        date_created,
        date_modified: date_created,
        job_type: params.job_type,
        status,
        payload: (params.payload === null
          ? Prisma.JsonNull
          : params.payload) as Prisma.InputJsonValue,
        results:
          params.results == null ? Prisma.JsonNull : (params.results as Prisma.InputJsonValue),
        invoked_by_id: params.invoked_by_id ?? undefined,
        activity_type: params.activity_type ?? undefined,
        depends_on_job_id: params.depends_on_job_id ?? undefined,
        trigger_on: toPrismaTriggerOn(params.trigger_on),
        scheduled_at: params.scheduled_at ?? undefined,
      },
    });
  } catch (err) {
    // A concurrent insert of the same id won the race
    if (reject && err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw jobIdExists();
    }
    throw err;
  }
}
