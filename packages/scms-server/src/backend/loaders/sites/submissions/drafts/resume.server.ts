import type { Prisma } from '@curvenote/scms-db';
import { getPrismaClient } from '../../../../prisma.server.js';

type DraftOnWorkVersion = { submissionVersionId: string };

export async function dbGetDraftOnWorkVersion(
  siteId: string,
  workVersionId: string,
): Promise<DraftOnWorkVersion | null> {
  const prisma = await getPrismaClient();
  const version = await prisma.submissionVersion.findFirst({
    where: { work_version_id: workVersionId, status: 'DRAFT', submission: { site_id: siteId } },
    orderBy: { date_created: 'desc' },
    select: { id: true },
  });
  if (!version) {
    return null;
  }
  return { submissionVersionId: version.id };
}

type UserDraftOnSite = { submissionVersionId: string; workId: string; metadata: Prisma.JsonValue };

export async function dbGetUserDraftsOnSite(
  tx: Prisma.TransactionClient,
  siteId: string,
  userId: string,
): Promise<UserDraftOnSite[]> {
  const versions = await tx.submissionVersion.findMany({
    where: {
      status: 'DRAFT',
      submitted_by_id: userId,
      submission: { site_id: siteId },
      work_version: { draft: true },
    },
    orderBy: { date_created: 'desc' },
    select: { id: true, work_version: { select: { work_id: true, metadata: true } } },
  });
  return versions.map(({ id, work_version }) => ({
    submissionVersionId: id,
    workId: work_version.work_id,
    metadata: work_version.metadata,
  }));
}
