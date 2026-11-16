import type { Prisma } from '@curvenote/scms-db';
import {
  error401,
  error403,
  error404,
  httpError,
  readFormDraft,
  scopes,
  UNFINISHED_VERSION_STATUSES,
} from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../../../prisma.server.js';
import type { SiteContext } from '../../../../context.site.server.js';
import type { UserDBO } from '../../../../db.types.js';
import { userHasWorkScope } from '../../../../scopes.helpers.server.js';
import { dbGetUserWorkRoles } from '../../../works/get.server.js';

function errorNoLongerDraft() {
  return httpError(400, 'This submission is no longer a draft');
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

export async function dbUpdateDraftVersion(
  tx: Prisma.TransactionClient,
  draft: DraftAsRead,
  data: Prisma.SubmissionVersionUncheckedUpdateManyInput,
) {
  const [updated] = await tx.submissionVersion.updateManyAndReturn({
    where: { id: draft.id, work_version_id: draft.work_version_id, status: 'DRAFT' },
    data,
  });
  if (!updated) {
    throw errorNoLongerDraft();
  }
  return updated;
}
