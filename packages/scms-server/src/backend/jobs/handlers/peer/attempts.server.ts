import { formatDate } from '@curvenote/common';
import { KnownJobTypes } from '@curvenote/scms-core/server';
import type { Prisma } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';
import type { Context } from '../../../context.server.js';
import { getPrismaClient } from '../../../prisma.server.js';
import type { StorageBackend } from '../../../storage/backend.server.js';
import { ensureJobRow } from '../../enqueue/ensureJobRow.server.js';
import { closeAsNotSent, type SendTarget } from './target.server.js';

export type SendJob = {
  ctx: Context;
  target: SendTarget;
  attempt: number;
  invokedById?: string;
  storage?: StorageBackend;
};

function alreadySettled(job: SendJob) {
  return `Attempt ${job.attempt} was already settled`;
}

function closeRow(
  tx: Prisma.TransactionClient,
  rowId: string,
  data: Prisma.PeerSentVersionUpdateManyMutationInput,
) {
  return tx.peerSentVersion.updateMany({
    where: { id: rowId, state: 'sending' },
    data: { ...data, date_modified: formatDate() },
  });
}

export async function retryLater(job: SendJob, rowId: string, delayMs: number): Promise<string> {
  const { attempt, target } = job;
  const scheduledAt = new Date(Date.now() + delayMs).toISOString();
  const prisma = await getPrismaClient();
  const queued = await prisma.$transaction(async (tx) => {
    const bumped = await tx.peerSentVersion.updateMany({
      where: { id: rowId, state: 'sending', attempts: attempt - 1 },
      data: { attempts: attempt, date_modified: formatDate() },
    });
    if (bumped.count === 0) {
      return false;
    }
    await ensureJobRow(
      {
        job_id: uuidv7(),
        job_type: KnownJobTypes.PEER_SUBMIT,
        payload: { submission_version_id: target.submissionVersionId, attempt: attempt + 1 },
        invoked_by_id: job.invokedById,
        scheduled_at: scheduledAt,
      },
      'SCHEDULED',
      tx,
    );
    return true;
  });
  if (!queued) {
    return alreadySettled(job);
  }
  return `Attempt ${attempt} not sent; retrying at ${scheduledAt}`;
}

export async function markSent(job: SendJob, rowId: string): Promise<string> {
  const prisma = await getPrismaClient();
  const closed = await prisma.$transaction((tx) =>
    closeRow(tx, rowId, { state: 'sent', attempts: job.attempt }),
  );
  if (closed.count === 0) {
    return alreadySettled(job);
  }
  return 'Sent';
}

export async function giveUp(job: SendJob, note: string): Promise<string> {
  const settled = await closeAsNotSent(job.target, note, job.attempt);
  if (!settled) {
    return alreadySettled(job);
  }
  return `Not sent: ${note}`;
}
