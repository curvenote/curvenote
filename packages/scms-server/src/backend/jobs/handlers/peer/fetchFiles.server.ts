import type { CreateJob } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';
import { FileUnavailable, type Receiver } from '@curvenote/submission-receiver';
import { z } from 'zod';
import type { Context } from '../../../context.server.js';
import { getPrismaClient } from '../../../prisma.server.js';
import { dbUpdateJob } from '../db.server.js';
import { jobReceiver, NO_RECEIVER } from './receiver.server.js';
import { scheduleDeliveryAfterJob } from './afterJob.server.js';

const PROCESS_TRANSITION = 'process';

const RETRY_LATER = '503 Service Unavailable';

const PayloadSchema = z.object({ b_id: z.string().min(1) });

async function latestFilesState(bId: string): Promise<string | null> {
  const prisma = await getPrismaClient();
  const latest = await prisma.peerReceivedVersion.findFirst({
    where: { received_submission_id: bId },
    orderBy: { version: 'desc' },
    select: { files_state: true },
  });
  return latest?.files_state ?? null;
}

async function processIfFetched(receiver: Receiver, bId: string): Promise<string> {
  const state = await latestFilesState(bId);
  if (state !== 'fetched') {
    return `Files for ${bId}: ${state ?? 'no version'}`;
  }
  const outcome = await receiver.transition({ bId, transition: PROCESS_TRANSITION });
  if (!outcome.ok) {
    return `Files for ${bId} fetched; ${outcome.issues.join('; ')}`;
  }
  return `Files for ${bId} fetched; ${outcome.state}`;
}

async function fetchOrRetry(receiver: Receiver, bId: string): Promise<void> {
  try {
    await receiver.fetchFiles(bId);
  } catch (error) {
    if (error instanceof FileUnavailable) {
      throw new Error(`${RETRY_LATER}: ${error.message}`);
    }
    throw error;
  }
}

async function processFetched(receiver: Receiver, bId: string): Promise<string> {
  await fetchOrRetry(receiver, bId);
  const state = await latestFilesState(bId);
  if (state === 'fetching') {
    throw new Error(`${RETRY_LATER}: the files for ${bId} are still being fetched`);
  }
  const message = await processIfFetched(receiver, bId);
  return message;
}

export async function peerFetchFilesHandler(ctx: Context, data: CreateJob) {
  const { b_id } = PayloadSchema.parse(data.payload);
  const receiver = await jobReceiver(ctx);
  if (!receiver) {
    return dbUpdateJob(data.id, { status: JobStatus.FAILED, message: NO_RECEIVER });
  }
  try {
    const message = await processFetched(receiver, b_id);
    const done = await dbUpdateJob(data.id, { status: JobStatus.COMPLETED, message });
    return done;
  } finally {
    await scheduleDeliveryAfterJob();
  }
}

export async function abandonFetchAfterJobFailure(ctx: Context, bId: string): Promise<void> {
  const receiver = await jobReceiver(ctx);
  if (!receiver) {
    return;
  }
  try {
    const abandoned = await receiver.abandonFetch(bId);
    if (!abandoned) {
      await processIfFetched(receiver, bId);
    }
  } finally {
    await scheduleDeliveryAfterJob();
  }
}
