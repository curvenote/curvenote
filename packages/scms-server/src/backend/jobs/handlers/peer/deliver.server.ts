import type { CreateJob } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';
import type { Context } from '../../../context.server.js';
import { dbUpdateJob } from '../db.server.js';
import { jobReceiver, NO_RECEIVER } from './receiver.server.js';
import { scheduleDeliveryAfterJob } from './afterJob.server.js';

export async function peerDeliverHandler(ctx: Context, data: CreateJob) {
  const receiver = await jobReceiver(ctx);
  if (!receiver) {
    return dbUpdateJob(data.id, { status: JobStatus.COMPLETED, message: NO_RECEIVER });
  }
  try {
    await receiver.flush();
  } finally {
    await scheduleDeliveryAfterJob();
  }
  return dbUpdateJob(data.id, { status: JobStatus.COMPLETED, message: 'Due status messages sent' });
}
