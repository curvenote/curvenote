import { formatDate } from '@curvenote/common';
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
import { workVersionLaneSelect } from './lane.server.js';

export const NO_LONGER_DRAFT = 'This submission is no longer a draft';

export function errorNoLongerDraft() {
  return httpError(400, NO_LONGER_DRAFT);
}

export const DRAFT_CHANGED =
  'This draft changed while you were saving. Reload the page and try again.';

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
      work_version: { select: { work_id: true, ...workVersionLaneSelect } },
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

function toDraft(version: SiteVersion) {
  if (version.status !== 'DRAFT') {
    return null;
  }
  return {
    ...version,
    workId: version.work_version.work_id,
    workVersionDraft: version.work_version.draft,
    workConfirmedVersions: version.work_version.work._count.versions,
    revision: version.submission._count.versions > 0,
  };
}

/** A DRAFT submission version, opened through a form or not. */
export type SiteDraft = NonNullable<ReturnType<typeof toDraft>>;

function toFormDraft(version: SiteVersion) {
  const stamp = readFormDraft(version);
  const draft = toDraft(version);
  if (!stamp || !draft) {
    return null;
  }
  return { ...draft, stamp };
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

async function getOwnedSiteVersion(
  ctx: SiteContext,
  submissionVersionId: string,
): Promise<SiteVersion> {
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
  return version;
}

export async function getOwnedFormDraft(
  ctx: SiteContext,
  submissionVersionId: string,
): Promise<FormDraft> {
  const draft = toFormDraft(await getOwnedSiteVersion(ctx, submissionVersionId));
  if (!draft) {
    throw errorNoLongerDraft();
  }
  return draft;
}

export const DRAFT_HAS_FORM = 'This draft was opened through a form: submit it there';

/**
 * Like `getOwnedFormDraft`, for a draft without a form: one an extension keeps itself.
 * A form draft is refused, since only its form knows what it still needs.
 */
export async function getOwnedDraftWithoutForm(
  ctx: SiteContext,
  submissionVersionId: string,
): Promise<SiteDraft> {
  const version = await getOwnedSiteVersion(ctx, submissionVersionId);
  const draft = toDraft(version);
  if (!draft) {
    throw errorNoLongerDraft();
  }
  if (readFormDraft(version)) {
    throw httpError(400, DRAFT_HAS_FORM);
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
  inTransaction?: (tx: Prisma.TransactionClient) => Promise<boolean>;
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
      data: {
        date_modified: formatDate(),
        ...data,
        metadata: metadata(current.metadata),
        occ: { increment: 1 },
      },
    });
    if (updated) {
      return updated;
    }
  }
  return null;
}

class DraftChanged extends Error {}

async function dbSaveDraftMetadata(
  tx: Prisma.TransactionClient,
  draft: DraftAsRead,
  change: DraftMetadataChange,
) {
  const saved = await dbUpdateDraftMetadata(tx, draft, change);
  if (!saved || !change.inTransaction) {
    return saved;
  }
  const written = await change.inTransaction(tx);
  if (!written) {
    throw new DraftChanged();
  }
  return saved;
}

export async function saveDraftMetadata(
  draft: DraftAsRead,
  change: DraftMetadataChange,
): Promise<StepCheck> {
  const prisma = await getPrismaClient();
  try {
    const updated = await prisma.$transaction((tx) => dbSaveDraftMetadata(tx, draft, change));
    if (!updated) {
      return { ok: false, message: DRAFT_CHANGED };
    }
    return { ok: true };
  } catch (error) {
    if (error instanceof DraftChanged) {
      return { ok: false, message: DRAFT_CHANGED };
    }
    throw error;
  }
}
