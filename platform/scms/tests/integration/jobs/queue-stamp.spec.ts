/* eslint-disable import/no-extraneous-dependencies */
/**
 * Against the real test database and pgmq (runs in `E2E · scms` after `prisma migrate
 * deploy`): with `api.machineTokenFormats.queue: stamp` a queued job's message carries a queue
 * stamp and no handshake, the consumer runs it, and a stamp never runs a row that is no longer
 * QUEUED.
 *
 * The flag is set for this file only, on the loaded config object `getConfig` caches, and restored
 * afterwards. Each test reads its own job's message by job id rather than draining the queue, so
 * other messages in the queue are left alone.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { JobStatus, Prisma } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';
import {
  enqueueAndDispatchJob,
  getConfig,
  getPrismaClient,
  processJobMessage,
  type JobQueueMessage,
} from '@curvenote/scms-server';

const created: string[] = [];
let savedFormats: unknown;

type QueueRow = { msg_id: bigint; read_ct: number; message: JobQueueMessage };

async function queuedMessage(jobId: string): Promise<QueueRow> {
  const prisma = await getPrismaClient();
  const rows = await prisma.$queryRaw<QueueRow[]>(
    Prisma.sql`SELECT msg_id, read_ct, message FROM pgmq.q_job WHERE message ->> 'job_id' = ${jobId}`,
  );
  expect(rows).toHaveLength(1);
  return rows[0];
}

async function removeMessage(msgId: bigint) {
  const prisma = await getPrismaClient();
  await prisma.$queryRaw(Prisma.sql`SELECT pgmq.delete('job', ${msgId}::bigint)`);
}

async function enqueueLoopback() {
  const jobId = uuidv7();
  created.push(jobId);
  await enqueueAndDispatchJob({ job_id: jobId, job_type: 'LOOPBACK', payload: {} });
  return jobId;
}

beforeAll(async () => {
  const api = (await getConfig()).api as unknown as Record<string, unknown>;
  savedFormats = api.machineTokenFormats;
  api.machineTokenFormats = { ...(savedFormats as object), queue: 'stamp' };
});

afterAll(async () => {
  const api = (await getConfig()).api as unknown as Record<string, unknown>;
  api.machineTokenFormats = savedFormats;
  const prisma = await getPrismaClient();
  await prisma.$queryRaw(
    Prisma.sql`SELECT pgmq.delete('job', msg_id) FROM pgmq.q_job WHERE message ->> 'job_id' = ANY(${created})`,
  );
  await prisma.job.deleteMany({ where: { id: { in: created } } });
});

describe('queue: stamp', () => {
  test("the pgmq row's message holds a stamp and no handshake", async () => {
    const jobId = await enqueueLoopback();
    const { message } = await queuedMessage(jobId);
    expect(Object.keys(message).sort()).toEqual(['job_id', 'job_type', 'stamp']);
    expect(message.stamp?.split('.')).toHaveLength(3);
  });

  test('a job enqueued with a stamp runs to COMPLETED (LOOPBACK)', async () => {
    const jobId = await enqueueLoopback();
    const row = await queuedMessage(jobId);
    await processJobMessage(row.message, { deliveryCount: 1, messageId: String(row.msg_id) });
    await removeMessage(row.msg_id);
    const prisma = await getPrismaClient();
    const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe(JobStatus.COMPLETED);
  }, 30_000);

  test('a stamped LOOPBACK message read after its row was set to CANCELLED does nothing', async () => {
    const jobId = await enqueueLoopback();
    const prisma = await getPrismaClient();
    const before = await prisma.job.update({
      where: { id: jobId },
      data: { status: JobStatus.CANCELLED },
    });
    const row = await queuedMessage(jobId);
    await processJobMessage(row.message, { deliveryCount: 1, messageId: String(row.msg_id) });
    await removeMessage(row.msg_id);
    const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe(JobStatus.CANCELLED);
    expect(job.messages).toEqual(before.messages);
    expect(job.date_modified).toEqual(before.date_modified);
  });
});
