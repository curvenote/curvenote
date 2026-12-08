import { Prisma } from '@curvenote/scms-db';
import { isFormDraft, readFormDraft, type FormTemplateStamp } from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../../../prisma.server.js';
import { newWorkLaneWhere, workVersionLaneSelect } from './lane.server.js';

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

type UserDraftOnSite = {
  submissionVersionId: string;
  workId: string;
  workVersionId: string;
  workVersionDraft: boolean;
  workConfirmedVersions: number;
  workTitle: string | null;
  dateCreated: string;
  dateModified: string;
  metadata: Prisma.JsonValue;
  draftMetadata: Prisma.JsonValue;
  stamp: FormTemplateStamp;
};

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
      work_version: { OR: [newWorkLaneWhere, { draft: false }] },
      metadata: { path: ['form', 'template'], not: Prisma.AnyNull },
    },
    orderBy: { date_modified: 'desc' },
    select: {
      id: true,
      status: true,
      metadata: true,
      date_created: true,
      date_modified: true,
      work_version_id: true,
      work_version: {
        select: { work_id: true, title: true, metadata: true, ...workVersionLaneSelect },
      },
    },
  });
  return versions.flatMap((version) => {
    const stamp = readFormDraft(version);
    if (!stamp) {
      return [];
    }
    return [
      {
        submissionVersionId: version.id,
        workId: version.work_version.work_id,
        workVersionId: version.work_version_id,
        workVersionDraft: version.work_version.draft,
        workConfirmedVersions: version.work_version.work._count.versions,
        workTitle: version.work_version.title,
        dateCreated: version.date_created,
        dateModified: version.date_modified,
        metadata: version.work_version.metadata,
        draftMetadata: version.metadata,
        stamp,
      },
    ];
  });
}

type UserFormDraftOnWork = {
  submissionVersionId: string;
  site: { name: string; title: string; metadata: Prisma.JsonValue };
};

export async function dbGetUserFormDraftsOnWork(
  workId: string,
  userId: string,
): Promise<UserFormDraftOnWork[]> {
  const prisma = await getPrismaClient();
  const versions = await prisma.submissionVersion.findMany({
    where: {
      status: 'DRAFT',
      submitted_by_id: userId,
      work_version: { work_id: workId },
      metadata: { path: ['form', 'template'], not: Prisma.AnyNull },
    },
    orderBy: { date_created: 'desc' },
    select: {
      id: true,
      status: true,
      metadata: true,
      submission: { select: { site: { select: { name: true, title: true, metadata: true } } } },
    },
  });
  return versions
    .filter(isFormDraft)
    .map(({ id, submission }) => ({ submissionVersionId: id, site: submission.site }));
}
