import { UNFINISHED_VERSION_STATUSES } from '@curvenote/scms-core/server';
import type { Prisma } from '@curvenote/scms-db';
import { getPrismaClient } from '../../prisma.server.js';

export type SubmittedVersion = { id: string; status: string };

export async function submittedVersions(
  submissionId: string,
  tx?: Prisma.TransactionClient,
): Promise<SubmittedVersion[]> {
  let db = tx;
  if (!db) {
    db = await getPrismaClient();
  }
  return db.submissionVersion.findMany({
    where: { submission_id: submissionId, status: { notIn: UNFINISHED_VERSION_STATUSES } },
    orderBy: [{ date_created: 'asc' }, { id: 'asc' }],
    select: { id: true, status: true },
  });
}
