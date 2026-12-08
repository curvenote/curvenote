import type { Prisma } from '@curvenote/scms-db';
import { getPrismaClient } from '../../prisma.server.js';

export type LatestReceivedVersion = { version: number; submissionVersionId: string };

export async function latestReceivedVersion(
  bId: string,
  tx?: Prisma.TransactionClient,
): Promise<LatestReceivedVersion | null> {
  let db = tx;
  if (!db) {
    db = await getPrismaClient();
  }
  const latest = await db.peerReceivedVersion.findFirst({
    where: { received_submission_id: bId },
    orderBy: { version: 'desc' },
    select: { version: true, submission_version_id: true },
  });
  if (!latest) {
    return null;
  }
  return { version: latest.version, submissionVersionId: latest.submission_version_id };
}

export async function latestReceivedStatus(
  bId: string,
  tx?: Prisma.TransactionClient,
): Promise<string | null> {
  const latest = await latestReceivedVersion(bId, tx);
  if (!latest) {
    return null;
  }
  let db = tx;
  if (!db) {
    db = await getPrismaClient();
  }
  const version = await db.submissionVersion.findUnique({
    where: { id: latest.submissionVersionId },
    select: { status: true },
  });
  return version?.status ?? null;
}
