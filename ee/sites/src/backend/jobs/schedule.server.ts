import { uuidv7 } from 'uuidv7';
import { dispatchJobWithHandshake, ensureJobRow } from '@curvenote/scms-server';
import type { DoiTx } from '../doi/types.js';
import type { DoiJobPayload } from './handler.server.js';
import type { DepositFailPayload } from './failedJob.server.js';
import { DoiJobTypes } from './names.js';

type InsertJobParams = {
  jobType:
    | typeof DoiJobTypes.CROSSREF_DEPOSIT
    | typeof DoiJobTypes.CROSSREF_POLL
    | typeof DoiJobTypes.DOI_SERVICE_ADD
    | typeof DoiJobTypes.DOI_NOTIFY;
  payload: DoiJobPayload;
  /** ISO time; in the future the row is SCHEDULED and the per-minute sweep dispatches it. */
  scheduledAt?: string;
  invokedById?: string;
};

const FAILS_ITS_ATTEMPT: ReadonlySet<string> = new Set([
  DoiJobTypes.CROSSREF_DEPOSIT,
  DoiJobTypes.CROSSREF_POLL,
]);

/**
 * The job row goes into the caller's transaction, so it commits together with the caller's writes
 * (e.g. `DoiDeposit.job_id`). `enqueueAndDispatchJob` opens its own transaction, so it is not used.
 * An immediate job is dispatched by the caller after commit with `dispatchJob`.
 *
 * A deposit or poll job also gets a BLOCKED `DOI_DEPOSIT_FAIL` that the job runner starts only if
 * the job fails, including when its message is dead-lettered, so a failed job never leaves its
 * attempt open. It is cancelled when the job completes.
 */
export async function insertJobRow(tx: DoiTx, params: InsertJobParams): Promise<{ jobId: string }> {
  const jobId = uuidv7();
  const scheduled = Boolean(params.scheduledAt && params.scheduledAt > new Date().toISOString());
  await ensureJobRow(
    {
      job_id: jobId,
      job_type: params.jobType,
      payload: params.payload,
      invoked_by_id: params.invokedById,
      scheduled_at: scheduled ? params.scheduledAt : undefined,
    },
    scheduled ? 'SCHEDULED' : 'QUEUED',
    tx,
  );
  if (FAILS_ITS_ATTEMPT.has(params.jobType)) {
    const payload: DepositFailPayload = { depositId: params.payload.depositId, failedJobId: jobId };
    await ensureJobRow(
      {
        job_id: uuidv7(),
        job_type: DoiJobTypes.DOI_DEPOSIT_FAIL,
        payload,
        invoked_by_id: params.invokedById,
        depends_on_job_id: jobId,
        trigger_on: 'failure',
      },
      'BLOCKED',
      tx,
    );
  }
  return { jobId };
}

export async function dispatchJob(jobId: string, jobType: string): Promise<void> {
  await dispatchJobWithHandshake({ id: jobId, job_type: jobType });
}
