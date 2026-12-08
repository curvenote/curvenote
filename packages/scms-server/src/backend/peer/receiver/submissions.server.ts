import type { Prisma } from '@curvenote/scms-db';
import type {
  ReceivedSubmission,
  ReceivedVersion,
  SettledFiles,
} from '@curvenote/submission-receiver';
import { getPrismaClient } from '../../prisma.server.js';
import { readReceivedBody } from './body.js';

const FETCHING_RECLAIM_MS = 10 * 60 * 1000;

type VersionRow = {
  version: number;
  idempotency_key: string;
  body_hash: string;
  submission_version_id: string;
  files_state: string;
};

function toVersion(row: VersionRow, metadata: unknown): ReceivedVersion {
  const body = readReceivedBody(metadata);
  return {
    version: row.version,
    idempotencyKey: row.idempotency_key,
    bodyHash: row.body_hash,
    metadata: body.metadata,
    files: body.files,
    filesState: row.files_state as ReceivedVersion['filesState'],
  };
}

async function readSubmission(
  where: Prisma.PeerReceivedSubmissionWhereUniqueInput,
  tx?: Prisma.TransactionClient,
): Promise<ReceivedSubmission | null> {
  let prisma = tx;
  if (!prisma) {
    prisma = await getPrismaClient();
  }
  const head = await prisma.peerReceivedSubmission.findUnique({ where });
  if (!head) {
    return null;
  }
  const rows = await prisma.peerReceivedVersion.findMany({
    where: { received_submission_id: head.id },
    orderBy: { version: 'asc' },
  });
  const bodies = await prisma.submissionVersion.findMany({
    where: { id: { in: rows.map((row) => row.submission_version_id) } },
    select: { id: true, metadata: true },
  });
  const metadataById = new Map(bodies.map((body) => [body.id, body.metadata]));
  return {
    bId: head.id,
    aRef: head.a_ref,
    peerOrigin: head.peer_origin,
    versions: rows.map((row) => toVersion(row, metadataById.get(row.submission_version_id))),
  };
}

export function findReceivedByBId(bId: string, tx?: Prisma.TransactionClient) {
  return readSubmission({ id: bId }, tx);
}

export function findReceivedByARef(peerOrigin: string, aRef: string) {
  return readSubmission({ peer_origin_a_ref: { peer_origin: peerOrigin, a_ref: aRef } });
}

export async function findReceivedByKey(idempotencyKey: string) {
  const prisma = await getPrismaClient();
  const row = await prisma.peerReceivedVersion.findUnique({
    where: { idempotency_key: idempotencyKey },
    select: { received_submission_id: true, version: true },
  });
  if (!row) {
    return null;
  }
  const submission = await findReceivedByBId(row.received_submission_id);
  const version = submission?.versions.find((item) => item.version === row.version);
  if (!submission || !version) {
    return null;
  }
  return { submission, version };
}

export async function claimReceivedFiles(bId: string, version: number): Promise<boolean> {
  const prisma = await getPrismaClient();
  const now = Date.now();
  const claimed = await prisma.peerReceivedVersion.updateMany({
    where: {
      received_submission_id: bId,
      version,
      OR: [
        { files_state: 'waiting' },
        {
          files_state: 'fetching',
          date_modified: { lt: new Date(now - FETCHING_RECLAIM_MS).toISOString() },
        },
      ],
    },
    data: { files_state: 'fetching', date_modified: new Date(now).toISOString() },
  });
  return claimed.count === 1;
}

export async function releaseReceivedFiles(bId: string, version: number): Promise<void> {
  const prisma = await getPrismaClient();
  await prisma.peerReceivedVersion.updateMany({
    where: { received_submission_id: bId, version, files_state: 'fetching' },
    data: { files_state: 'waiting', date_modified: new Date().toISOString() },
  });
}

type Settling = { bId: string; version: number; state: SettledFiles };

export async function settleReceivedFiles(
  { bId, version, state }: Settling,
  tx?: Prisma.TransactionClient,
): Promise<boolean> {
  let prisma = tx;
  if (!prisma) {
    prisma = await getPrismaClient();
  }
  const settled = await prisma.peerReceivedVersion.updateMany({
    where: {
      received_submission_id: bId,
      version,
      files_state: { in: ['waiting', 'fetching'] },
    },
    data: { files_state: state, date_modified: new Date().toISOString() },
  });
  return settled.count === 1;
}
