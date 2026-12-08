import { formatDate } from '@curvenote/common';
import type { Prisma } from '@curvenote/scms-db';
import type { StatusMessage } from '@curvenote/scms-peer';
import type { OutboxMessage } from '@curvenote/submission-receiver';
import { uuidv7 } from 'uuidv7';
import { getPrismaClient } from '../../prisma.server.js';
import { isUniqueViolation } from './unique.js';

const OUT = 'out';

const SENDING_RECLAIM_MS = 10 * 60 * 1000;

type MessageRow = Prisma.PeerMessageGetPayload<Record<string, never>>;

type NewEntry = { peerOrigin: string; dueAt: number };

function isoTime(ms: number): string {
  return new Date(ms).toISOString();
}

function toMessage(row: MessageRow): StatusMessage {
  return {
    id: row.message_id,
    type: row.type,
    seq: row.seq,
    sentAt: row.date_created,
    aRef: row.a_ref,
    bId: row.b_id,
    version: row.version,
    data: row.data as Record<string, unknown>,
  };
}

function toEntry(row: MessageRow): OutboxMessage {
  let dueAt = 0;
  if (row.due_at) {
    dueAt = Date.parse(row.due_at);
  }
  return {
    message: toMessage(row),
    peerOrigin: row.peer_origin,
    state: row.state as OutboxMessage['state'],
    attempts: row.attempts,
    dueAt,
  };
}

export async function insertOut(
  tx: Prisma.TransactionClient,
  message: Omit<StatusMessage, 'seq'>,
  entry: NewEntry,
): Promise<OutboxMessage> {
  const last = await tx.peerMessage.aggregate({
    where: { direction: OUT, b_id: message.bId, version: message.version },
    _max: { seq: true },
  });
  const row = await tx.peerMessage.create({
    data: {
      id: uuidv7(),
      direction: OUT,
      peer_origin: entry.peerOrigin,
      message_id: message.id,
      a_ref: message.aRef,
      b_id: message.bId,
      version: message.version,
      seq: (last._max.seq ?? 0) + 1,
      type: message.type,
      data: message.data as Prisma.InputJsonObject,
      state: 'pending',
      due_at: isoTime(entry.dueAt),
      date_created: message.sentAt,
      date_modified: formatDate(),
    },
  });
  return toEntry(row);
}

async function insertNext(message: Omit<StatusMessage, 'seq'>, entry: NewEntry) {
  const prisma = await getPrismaClient();
  return prisma.$transaction((tx) => insertOut(tx, message, entry));
}

export async function enqueueOut(
  message: Omit<StatusMessage, 'seq'>,
  entry: NewEntry,
): Promise<OutboxMessage> {
  try {
    const added = await insertNext(message, entry);
    return added;
  } catch (error) {
    if (!isUniqueViolation(error)) {
      throw error;
    }
  }
  return insertNext(message, entry);
}

const ORDER: Prisma.PeerMessageOrderByWithRelationInput[] = [
  { date_created: 'asc' },
  { seq: 'asc' },
];

function byOrder(first: MessageRow, second: MessageRow): number {
  return first.date_created.localeCompare(second.date_created) || first.seq - second.seq;
}

export async function claimDueOut(now: number): Promise<OutboxMessage[]> {
  const prisma = await getPrismaClient();
  const rows = await prisma.peerMessage.updateManyAndReturn({
    where: {
      direction: OUT,
      OR: [
        { state: 'pending', due_at: { lte: isoTime(now) } },
        { state: 'sending', date_modified: { lt: isoTime(now - SENDING_RECLAIM_MS) } },
      ],
    },
    data: { state: 'sending', date_modified: isoTime(now) },
  });
  return rows.sort(byOrder).map(toEntry);
}

export async function updateOutEntry(entry: OutboxMessage): Promise<void> {
  const prisma = await getPrismaClient();
  await prisma.peerMessage.updateMany({
    where: { direction: OUT, peer_origin: entry.peerOrigin, message_id: entry.message.id },
    data: {
      state: entry.state,
      attempts: entry.attempts,
      due_at: isoTime(entry.dueAt),
      date_modified: formatDate(),
    },
  });
}

export async function listOut(): Promise<OutboxMessage[]> {
  const prisma = await getPrismaClient();
  const rows = await prisma.peerMessage.findMany({ where: { direction: OUT }, orderBy: ORDER });
  return rows.map(toEntry);
}

export async function messagesOut(bId: string, version: number): Promise<StatusMessage[]> {
  const prisma = await getPrismaClient();
  const rows = await prisma.peerMessage.findMany({
    where: { direction: OUT, b_id: bId, version },
    orderBy: { seq: 'asc' },
  });
  return rows.map(toMessage);
}
