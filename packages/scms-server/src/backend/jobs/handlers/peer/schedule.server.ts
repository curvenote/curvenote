import { KnownJobTypes } from '@curvenote/scms-core/server';
import { SENDER_INTEGRATION } from '@curvenote/scms-peer';
import { JobStatus, Prisma } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';
import { getPrismaClient } from '../../../prisma.server.js';
import { ensureJobRow } from '../../enqueue/ensureJobRow.server.js';

async function earliestDue(): Promise<string | null> {
  const prisma = await getPrismaClient();
  const peers = await prisma.peer.findMany({
    where: { integration: SENDER_INTEGRATION, status: 'ACTIVE' },
    select: { origin: true },
  });
  const first = await prisma.peerMessage.findFirst({
    where: {
      direction: 'out',
      state: 'pending',
      due_at: { not: null },
      peer_origin: { in: peers.map(({ origin }) => origin) },
    },
    orderBy: { due_at: 'asc' },
    select: { due_at: true },
  });
  return first?.due_at ?? null;
}

export async function schedulePeerDelivery(now: number): Promise<void> {
  const due = await earliestDue();
  if (!due) {
    return;
  }
  let scheduledAt = new Date(now).toISOString();
  if (due > scheduledAt) {
    scheduledAt = due;
  }
  const prisma = await getPrismaClient();
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${KnownJobTypes.PEER_DELIVER}))`,
    );
    const waiting = await tx.job.findFirst({
      where: {
        job_type: KnownJobTypes.PEER_DELIVER,
        status: JobStatus.SCHEDULED,
        scheduled_at: { lte: scheduledAt },
      },
      select: { id: true },
    });
    if (waiting) {
      return;
    }
    await ensureJobRow(
      {
        job_id: uuidv7(),
        job_type: KnownJobTypes.PEER_DELIVER,
        payload: {},
        scheduled_at: scheduledAt,
      },
      JobStatus.SCHEDULED,
      tx,
    );
  });
}
