import { DOI_DEPOSIT_STATUS } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';
import type { DoiDeps } from '../doi/types.js';
import { isOpenDeposit } from '../registration/result.server.js';
import { DoiJobTypes } from './names.js';

export type CallbackOutcome =
  'missing_id' | 'unknown_id' | 'settled' | 'poll_brought_forward' | 'no_scheduled_poll';

export async function bringPollForward(
  prisma: DoiDeps['prisma'],
  externalId: string | null,
): Promise<CallbackOutcome> {
  if (!externalId) {
    return 'missing_id';
  }
  const deposit = await prisma.doiDeposit.findUnique({
    where: { doi_batch_id: externalId },
    select: { status: true, job_id: true },
  });
  if (!deposit) {
    return 'unknown_id';
  }
  if (!isOpenDeposit(deposit.status)) {
    return 'settled';
  }
  if (deposit.status !== DOI_DEPOSIT_STATUS.QUEUED || !deposit.job_id) {
    return 'no_scheduled_poll';
  }
  const nowIso = new Date().toISOString();
  const moved = await prisma.job.updateMany({
    where: {
      id: deposit.job_id,
      status: JobStatus.SCHEDULED,
      job_type: DoiJobTypes.CROSSREF_POLL,
    },
    data: { scheduled_at: nowIso, date_modified: nowIso },
  });
  return moved.count === 1 ? 'poll_brought_forward' : 'no_scheduled_poll';
}
