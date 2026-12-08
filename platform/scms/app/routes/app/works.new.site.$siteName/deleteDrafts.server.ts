import {
  dangerouslyHardDeleteDraftSubmissionVersions,
  getPrismaClient,
  type SecureContext,
} from '@curvenote/scms-server';
import type { DraftInProgress } from './draftsInProgress.server';
import { listDraftsInProgress } from './startFromScratch.server';

type DeleteRefusal = { ok: false; status: 404 | 409; message: string };

type DeleteResult = { ok: true } | DeleteRefusal;

type DeletedDrafts = { deleted: number; failed: number };

const SHARED_WORK =
  'This work has another draft on this site, so it can only be deleted from its page';

async function hasOtherDraftOnSite(siteName: string, draft: DraftInProgress): Promise<boolean> {
  const prisma = await getPrismaClient();
  const others = await prisma.submissionVersion.count({
    where: {
      status: 'DRAFT',
      id: { not: draft.submissionVersionId },
      submission: { work_id: draft.workId, site: { name: siteName } },
    },
  });
  return others > 0;
}

async function deleteOwnDraft(
  ctx: SecureContext,
  siteName: string,
  draft: DraftInProgress,
): Promise<DeleteResult> {
  const shared = await hasOtherDraftOnSite(siteName, draft);
  if (shared) {
    return { ok: false, status: 409, message: SHARED_WORK };
  }
  await dangerouslyHardDeleteDraftSubmissionVersions(ctx, siteName, draft.workId, ctx.user.id, {
    deleteDraftWorkVersions: true,
    submissionVersionId: draft.submissionVersionId,
  });
  return { ok: true };
}

export async function deleteDraftInProgress(
  ctx: SecureContext,
  siteName: string,
  workId: string,
): Promise<DeleteResult> {
  const drafts = await listDraftsInProgress(ctx, siteName);
  const draft = drafts.find((listed) => listed.workId === workId);
  if (!draft) {
    return { ok: false, status: 404, message: 'Draft submission not found' };
  }
  return deleteOwnDraft(ctx, siteName, draft);
}

export async function deleteAllDraftsInProgress(
  ctx: SecureContext,
  siteName: string,
): Promise<DeletedDrafts> {
  const drafts = await listDraftsInProgress(ctx, siteName);
  const results = await Promise.allSettled(
    drafts.map((draft) => deleteOwnDraft(ctx, siteName, draft)),
  );
  const deleted = results.filter((result) => result.status === 'fulfilled' && result.value.ok);
  for (const result of results) {
    if (result.status === 'rejected') {
      console.error('Failed to delete a draft submission:', result.reason);
    }
  }
  return { deleted: deleted.length, failed: results.length - deleted.length };
}
