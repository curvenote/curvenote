import type { Prisma } from '@curvenote/scms-db';
import type { WorkVersionFields } from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../../../prisma.server.js';

export type DraftWorkVersion = WorkVersionFields & { occ: number };

export async function dbGetDraftWorkVersion(
  workVersionId: string,
  tx?: Prisma.TransactionClient,
): Promise<DraftWorkVersion> {
  const client = tx ?? (await getPrismaClient());
  const version = await client.workVersion.findUnique({
    where: { id: workVersionId },
    select: { title: true, authors: true, author_details: true, metadata: true, occ: true },
  });
  return version ?? { title: '', authors: [], author_details: [], metadata: {}, occ: 0 };
}
