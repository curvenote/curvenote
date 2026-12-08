import { formatDate } from '@curvenote/common';
import type { Prisma } from '@curvenote/scms-db';
import type { SenderStore, SentSubmission } from '@curvenote/submission-sender';
import { getPrismaClient } from '../../prisma.server.js';
import { recordInMessage } from './messages.server.js';
import { appendNotes, readNotes } from './notes.server.js';

type SentRow = Prisma.PeerSentVersionGetPayload<Record<string, never>>;

type Sent = { aRef: string; receiverOrigin: string };

async function sentRows(db: Prisma.TransactionClient, { aRef, receiverOrigin }: Sent) {
  return db.peerSentVersion.findMany({
    where: { submission_id: aRef, receiver_origin: receiverOrigin },
    orderBy: { version: 'asc' },
  });
}

function stillCurrent(row: SentRow): boolean {
  return row.state !== 'not_sent';
}

function toSubmission(aRef: string, rows: SentRow[]): SentSubmission {
  const withBId = rows.filter((row) => row.b_id !== null);
  const current = rows.filter(stillCurrent).pop() ?? rows[rows.length - 1];
  return {
    aRef,
    bId: withBId[withBId.length - 1]?.b_id ?? null,
    currentVersion: current.version,
    lastAppliedSeq: Object.fromEntries(rows.map((row) => [row.version, row.last_applied_seq])),
    notes: readNotes(rows),
  };
}

async function raiseLastApplied(
  tx: Prisma.TransactionClient,
  sent: Sent,
  lastAppliedSeq: SentSubmission['lastAppliedSeq'],
) {
  for (const [version, seq] of Object.entries(lastAppliedSeq)) {
    await tx.peerSentVersion.updateMany({
      where: {
        submission_id: sent.aRef,
        receiver_origin: sent.receiverOrigin,
        version: Number(version),
        last_applied_seq: { lt: seq },
      },
      data: { last_applied_seq: seq, date_modified: formatDate() },
    });
  }
}

async function saveSubmission(receiverOrigin: string, submission: SentSubmission) {
  const sent = { aRef: submission.aRef, receiverOrigin };
  const prisma = await getPrismaClient();
  await prisma.$transaction(async (tx) => {
    const rows = await sentRows(tx, sent);
    if (rows.length === 0) {
      throw new Error(`Submission ${submission.aRef} was never sent to ${receiverOrigin}`);
    }
    if (submission.bId) {
      await tx.peerSentVersion.updateMany({
        where: {
          submission_id: sent.aRef,
          receiver_origin: receiverOrigin,
          version: submission.currentVersion,
        },
        data: { b_id: submission.bId, date_modified: formatDate() },
      });
    }
    await appendNotes(tx, rows, submission.notes);
    await raiseLastApplied(tx, sent, submission.lastAppliedSeq);
  });
}

export function createDbSenderStore(receiverOrigin: string): SenderStore {
  return {
    async find(aRef) {
      const prisma = await getPrismaClient();
      const rows = await sentRows(prisma, { aRef, receiverOrigin });
      if (rows.length === 0) {
        return null;
      }
      return toSubmission(aRef, rows);
    },
    save: (submission) => saveSubmission(receiverOrigin, submission),
    recordMessage: (message) => recordInMessage(receiverOrigin, message),
  };
}
