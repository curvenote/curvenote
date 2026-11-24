/**
 * The real job queue (pgmq, `job`) and its real consumer: `drainOneJob` with `processJobMessage`,
 * exactly what POST /v1/jobs/push-to-drain runs, here in the test process so a flow decides when a
 * message is delivered (now, hours later, twice). The server's own drain is paused for the suite
 * (`_JobQueueDrainConfig.paused`, as an admin pauses it), so the test is the only consumer.
 *
 * Needs pgmq: a database without it (a local one migrated by hand) has no queue, and the specs
 * that enqueue skip there (`describeWithQueue`). CI's Postgres has it.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe } from 'vitest';
import type { JobRegistration } from '@curvenote/scms-core';
import { Prisma, getLowLevelPrismaClient } from '@curvenote/scms-db';
import {
  drainOneJob,
  processJobMessage,
  type JobQueueDeliveryMetadata,
  type JobQueueMessage,
} from '@curvenote/scms-server';

export type QueueRow = { msg_id: bigint; read_ct: number; message: JobQueueMessage };

const prisma = await getLowLevelPrismaClient();

/** Whether the database has the pgmq job queue. */
export const QUEUE_AVAILABLE: boolean = await (async () => {
  try {
    const rows = await prisma.$queryRaw<{ present: boolean }[]>(
      Prisma.sql`SELECT to_regclass('pgmq.q_job') IS NOT NULL AS present`,
    );
    return Boolean(rows[0]?.present);
  } catch {
    return false;
  }
})();

/** A `describe` that needs the real queue: skipped, with the reason in its name, without pgmq. */
export const describeWithQueue: typeof describe = QUEUE_AVAILABLE
  ? describe
  : (describe.skip as typeof describe);

/** Pauses the server's drain, so only the test consumes the queue. */
export async function pauseServerDrain(): Promise<void> {
  await prisma.$executeRaw(
    Prisma.sql`UPDATE "_JobQueueDrainConfig" SET paused = true WHERE id = 1`,
  );
}

/** The queue rows for a job (in flight or not). */
export async function queuedMessages(jobId: string): Promise<QueueRow[]> {
  return prisma.$queryRaw<QueueRow[]>(
    Prisma.sql`SELECT msg_id, read_ct, message FROM pgmq.q_job WHERE message ->> 'job_id' = ${jobId} ORDER BY msg_id`,
  );
}

/** The one queue row for a job. */
export async function queuedMessage(jobId: string): Promise<QueueRow> {
  const rows = await queuedMessages(jobId);
  if (rows.length !== 1)
    throw new Error(`Expected one queue message for ${jobId}, found ${rows.length}`);
  return rows[0];
}

/** A leased message's visibility timeout runs out now (pgmq.set_vt), so it is delivered again. */
export async function expireLease(jobId: string): Promise<void> {
  for (const row of await queuedMessages(jobId)) {
    await prisma.$queryRaw(
      Prisma.sql`SELECT msg_id FROM pgmq.set_vt('job', ${row.msg_id}::bigint, 0)`,
    );
  }
}

/** Puts a message on the queue as a sender with the queue's credentials would (pgmq.send). */
export async function sendRaw(message: Record<string, unknown>): Promise<bigint> {
  const rows = await prisma.$queryRaw<{ send: bigint }[]>(
    Prisma.sql`SELECT pgmq.send('job', ${JSON.stringify(message)}::jsonb) AS send`,
  );
  return rows[0].send;
}

export type Delivery = { message: JobQueueMessage; metadata: JobQueueDeliveryMetadata };

/**
 * Runs the real consumer until no message for `jobId` is left to deliver: each round is one
 * `drainOneJob`, which reads one message (any job's), runs `processJobMessage` and acks it. A
 * consumer that throws for this job's message (a handler failure pgmq would redeliver after its
 * lease) stops the drain and is returned. `extensionJobs` are the registrations the server passes (core: none).
 */
export async function drainJob(
  jobId: string,
  opts: { extensionJobs?: JobRegistration[]; deadlineMs?: number } = {},
): Promise<{ deliveries: Delivery[]; error?: unknown }> {
  const deliveries: Delivery[] = [];
  const deadline = Date.now() + (opts.deadlineMs ?? 30_000);
  const consume = async (message: JobQueueMessage, metadata: JobQueueDeliveryMetadata) => {
    deliveries.push({ message, metadata });
    await processJobMessage(message, metadata, { extensionJobs: opts.extensionJobs ?? [] });
  };
  while (Date.now() < deadline) {
    const pending = await prisma.$queryRaw<{ n: bigint }[]>(
      Prisma.sql`SELECT count(*) AS n FROM pgmq.q_job WHERE message ->> 'job_id' = ${jobId} AND vt <= clock_timestamp()`,
    );
    if (Number(pending[0].n) === 0) return { deliveries };
    try {
      const didWork = await drainOneJob(consume);
      if (!didWork) return { deliveries };
    } catch (error) {
      // A throw for this job's message is the flow's result. One for another job's message (one
      // an earlier flow left queued) leaves that message leased, as pgmq would, and the drain goes on
      const last = deliveries[deliveries.length - 1];
      if (last?.message.job_id === jobId) return { deliveries, error };
      console.warn('[flows] another job failed in the consumer; its message stays leased', {
        job_id: last?.message.job_id,
      });
    }
  }
  throw new Error(`The queue still holds a message for ${jobId} after the deadline`);
}
