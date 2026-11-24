import type { EnqueueJobParams, EnqueueJobResult } from '@curvenote/scms-core';
import { KnownJobTypes } from '@curvenote/scms-core/server';
import { JobStatus } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';
import { getPrismaClient } from '../../prisma.server.js';
import { dispatchJobWithHandshake } from './dispatchJob.server.js';
import { ensureJobRow } from './ensureJobRow.server.js';
import { validateEnqueueLiveDoi } from './validateEnqueueLiveDoi.server.js';
import { validateEnqueuePublishingScopes } from './validateEnqueuePublishingScopes.server.js';

/** CLI drives lifecycle via PATCH with API token; no queue consumer work. */
export const CLI_TRACKED_JOB_TYPES: ReadonlySet<string> = new Set([KnownJobTypes.CLI_CHECK]);

/**
 * Insert parent (QUEUED) + optional BLOCKED dependents, mint handshake, dispatch parent only.
 * Any job type: server-side creators call this directly. The HTTP allow-list is POST /v1/jobs's.
 * `onExistingId: 'reject'` makes an existing parent id a 409 before anything is written or
 * dispatched; the default keeps the idempotent insert.
 * Converter tasks with `payload.work_version_id` are linked at enqueue so QUEUED jobs
 * appear on the work timeline without scanning Job.payload JSONB.
 */
export async function enqueueAndDispatchJob(params: EnqueueJobParams): Promise<EnqueueJobResult> {
  const prisma = await getPrismaClient();

  if (params.job_type === KnownJobTypes.CONVERTER_TASK && !params.activity_type) {
    params = {
      ...params,
      activity_type: 'CONVERTER_TASK_STARTED',
    };
  }

  const dependents = params.dependents ?? [];

  console.log('[enqueue] enqueueAndDispatchJob: start', {
    job_id: params.job_id,
    job_type: params.job_type,
    dependent_count: dependents.length,
  });

  await validateEnqueuePublishingScopes(params);
  await validateEnqueueLiveDoi(params);

  const nowIso = new Date().toISOString();
  const isFutureScheduled = Boolean(params.scheduled_at && params.scheduled_at > nowIso);
  const parentStatus = isFutureScheduled ? JobStatus.SCHEDULED : JobStatus.QUEUED;
  const converterWorkVersionId =
    params.job_type === KnownJobTypes.CONVERTER_TASK &&
    typeof params.payload?.work_version_id === 'string'
      ? params.payload.work_version_id
      : null;

  await prisma.$transaction(async (tx) => {
    await ensureJobRow(
      {
        job_id: params.job_id,
        job_type: params.job_type,
        payload: params.payload,
        invoked_by_id: params.invoked_by_id,
        activity_type: params.activity_type,
        results: params.results,
        scheduled_at: isFutureScheduled ? params.scheduled_at : undefined,
      },
      parentStatus,
      tx,
      // With 'reject' an existing id is a 409 here, inside the transaction: no row is written and
      // nothing below (link, dependents, dispatch) runs
      { onExisting: params.onExistingId },
    );

    if (converterWorkVersionId) {
      await tx.linkedJob.create({
        data: {
          id: uuidv7(),
          date_created: nowIso,
          job_id: params.job_id,
          work_version_id: converterWorkVersionId,
        },
        select: { id: true },
      });
    }

    for (const dep of dependents) {
      await ensureJobRow(
        {
          job_id: dep.job_id,
          job_type: dep.job_type,
          payload: dep.payload,
          invoked_by_id: params.invoked_by_id,
          activity_type: dep.activity_type,
          depends_on_job_id: params.job_id,
          trigger_on: dep.trigger_on,
        },
        JobStatus.BLOCKED,
        tx,
      );
    }
  });

  if (CLI_TRACKED_JOB_TYPES.has(params.job_type)) {
    console.log('[enqueue] enqueueAndDispatchJob: CLI-tracked job — row only, no dispatch', {
      job_id: params.job_id,
      job_type: params.job_type,
    });
    return {
      job_id: params.job_id,
      job_type: params.job_type,
      status: isFutureScheduled ? 'SCHEDULED' : 'DISPATCHED',
      dependent_job_ids: dependents.length > 0 ? dependents.map((d) => d.job_id) : undefined,
    };
  }

  if (isFutureScheduled) {
    console.log('[enqueue] enqueueAndDispatchJob: scheduled for future — row only, no dispatch', {
      job_id: params.job_id,
      job_type: params.job_type,
      scheduled_at: params.scheduled_at,
    });
    return {
      job_id: params.job_id,
      job_type: params.job_type,
      status: 'SCHEDULED',
      dependent_job_ids: dependents.length > 0 ? dependents.map((d) => d.job_id) : undefined,
    };
  }

  const { messageId } = await dispatchJobWithHandshake({
    id: params.job_id,
    job_type: params.job_type,
  });

  console.log('[enqueue] enqueueAndDispatchJob: dispatched', {
    job_id: params.job_id,
    job_type: params.job_type,
    messageId,
    dependent_job_ids: dependents.map((d) => d.job_id),
  });

  return {
    job_id: params.job_id,
    job_type: params.job_type,
    status: 'DISPATCHED',
    dependent_job_ids: dependents.length > 0 ? dependents.map((d) => d.job_id) : undefined,
  };
}
