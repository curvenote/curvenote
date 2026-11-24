import type { Prisma } from '@curvenote/scms-db';
import {
  error401,
  error403,
  error404,
  httpError,
  readFormDraft,
  scopes,
  UNFINISHED_VERSION_STATUSES,
  type StepCheck,
} from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../../../prisma.server.js';
import type { SiteContext } from '../../../../context.site.server.js';
import type { UserDBO } from '../../../../db.types.js';
import { userHasWorkScope } from '../../../../scopes.helpers.server.js';
import { dbGetUserWorkRoles } from '../../../works/get.server.js';

function errorNoLongerDraft() {
  return httpError(400, 'This submission is no longer a draft');
}

const DRAFT_CHANGED = 'This draft changed while you were saving. Reload the page and try again.';

export function errorDraftChanged() {
  return httpError(409, DRAFT_CHANGED);
}

async function dbGetSiteVersion(siteId: string, submissionVersionId: string) {
  const prisma = await getPrismaClient();
  const version = await prisma.submissionVersion.findUnique({
    where: { id: submissionVersionId },
    select: {
      id: true,
      status: true,
      metadata: true,
      work_version_id: true,
      work_version: { select: { work_id: true, draft: true } },
      submission: {
        select: {
          id: true,
          site_id: true,
          collection_id: true,
          kind_id: true,
          _count: {
            select: { versions: { where: { status: { notIn: UNFINISHED_VERSION_STATUSES } } } },
          },
        },
      },
    },
  });
  return version?.submission.site_id === siteId ? version : null;
}

type SiteVersion = NonNullable<Awaited<ReturnType<typeof dbGetSiteVersion>>>;

function toFormDraft(version: SiteVersion) {
  const stamp = readFormDraft(version);
  if (!stamp) {
    return null;
  }
  return {
    ...version,
    stamp,
    workId: version.work_version.work_id,
    workVersionDraft: version.work_version.draft,
    revision: version.submission._count.versions > 0,
  };
}

export type FormDraft = NonNullable<ReturnType<typeof toFormDraft>>;

export async function dbGetFormDraft(
  siteId: string,
  submissionVersionId: string,
): Promise<FormDraft | null> {
  const version = await dbGetSiteVersion(siteId, submissionVersionId);
  return version && toFormDraft(version);
}

export async function userCanChangeDraft(user: UserDBO, workId: string): Promise<boolean> {
  const workRoles = await dbGetUserWorkRoles(user.id, workId);
  return userHasWorkScope(
    { ...user, work_roles: workRoles },
    scopes.work.id.submissions.submit,
    workId,
  );
}

export async function getOwnedFormDraft(
  ctx: SiteContext,
  submissionVersionId: string,
): Promise<FormDraft> {
  if (!ctx.user) {
    throw error401();
  }
  const version = await dbGetSiteVersion(ctx.site.id, submissionVersionId);
  if (!version) {
    throw error404('Draft not found');
  }
  if (!(await userCanChangeDraft(ctx.user, version.work_version.work_id))) {
    throw error403('Only an owner of the work can change this draft');
  }
  const draft = toFormDraft(version);
  if (!draft) {
    throw errorNoLongerDraft();
  }
  return draft;
}

type DraftAsRead = Pick<FormDraft, 'id' | 'work_version_id'>;

function stillDraft(draft: DraftAsRead) {
  return { id: draft.id, work_version_id: draft.work_version_id, status: 'DRAFT' };
}

type DraftVersionChange = Omit<
  Prisma.SubmissionVersionUncheckedUpdateManyInput,
  'metadata' | 'occ'
>;

export async function dbUpdateDraftVersion(
  tx: Prisma.TransactionClient,
  draft: DraftAsRead,
  data: DraftVersionChange,
) {
  const [updated] = await tx.submissionVersion.updateManyAndReturn({
    where: stillDraft(draft),
    data,
  });
  if (!updated) {
    throw errorNoLongerDraft();
  }
  return updated;
}

const MAX_METADATA_WRITE_ATTEMPTS = 5;

type DraftMetadataChange = {
  metadata: (current: Prisma.JsonValue) => Prisma.InputJsonObject;
  data?: DraftVersionChange;
};

export async function dbUpdateDraftMetadata(
  tx: Prisma.TransactionClient,
  draft: DraftAsRead,
  { metadata, data }: DraftMetadataChange,
) {
  for (let attempt = 0; attempt < MAX_METADATA_WRITE_ATTEMPTS; attempt++) {
    const current = await tx.submissionVersion.findFirst({
      where: stillDraft(draft),
      select: { metadata: true, occ: true },
    });
    if (!current) {
      throw errorNoLongerDraft();
    }
    const [updated] = await tx.submissionVersion.updateManyAndReturn({
      where: { ...stillDraft(draft), occ: current.occ },
      data: { ...data, metadata: metadata(current.metadata), occ: { increment: 1 } },
    });
    if (updated) {
      return updated;
    }
  }
  return null;
}

export async function saveDraftMetadata(
  draft: DraftAsRead,
  change: DraftMetadataChange,
): Promise<StepCheck> {
  const prisma = await getPrismaClient();
  const updated = await prisma.$transaction((tx) => dbUpdateDraftMetadata(tx, draft, change));
  if (!updated) {
    return { ok: false, message: DRAFT_CHANGED };
  }
  return { ok: true };
}
