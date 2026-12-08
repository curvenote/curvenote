import {
  findWorkByVersion,
  SecureContext,
  sites,
  type Context,
  type SiteContextWithUser,
} from '@curvenote/scms-server';
import type { FilesStepConfig, StepCheck } from '@curvenote/scms-core';
import { siteSubmissionMetadataKey } from '@curvenote/scms-core/server';
import { confirmWorkVersion } from '../works.$workId.upload.$workVersionId/confirmWorkVersion.server';
import { loadWorkUploadDetails } from '../works.$workId.upload.$workVersionId/loadWorkUploadDetails.server';
import {
  FILES_CANT_CHANGE,
  findDraftWork,
  NO_UPLOAD,
  refusal,
  RELOAD_PAGE,
  userCanUpload,
  type NewWorkUploadData,
} from './draftUploads.server';
import { newWorkUploadConfig } from './newWorkUploadConfig.server';
import { dropStartMarker } from './newWorkSteps.server';

type FormDraft = sites.submissions.drafts.FormDraft;

type EditUploads<T> = (draft: FormDraft) => Promise<T>;

export async function stageOnNewVersion<T>(
  ctx: SiteContextWithUser,
  draft: FormDraft,
  edit: EditUploads<T>,
) {
  const secureCtx = new SecureContext(ctx);
  const started = await sites.submissions.drafts.startDraftVersion(secureCtx, draft, ctx.site.name);
  if (!started.ok) {
    return refusal(403, started.message);
  }
  const moved = await sites.submissions.drafts.dbGetFormDraft(ctx.site.id, draft.id);
  if (!moved) {
    return refusal(400, RELOAD_PAGE);
  }
  return edit(moved);
}

type RemoveAddedFile<T> = { path: FormDataEntryValue | null; edit: EditUploads<T> };

export async function removeAddedFile<T>(
  ctx: SiteContextWithUser,
  draft: FormDraft,
  { path, edit }: RemoveAddedFile<T>,
) {
  const version = await findWorkByVersion(draft.work_version_id);
  if (
    !version ||
    typeof path !== 'string' ||
    !sites.submissions.drafts.addedFilePaths(version).includes(path)
  ) {
    return refusal(403, FILES_CANT_CHANGE);
  }
  const removed = await edit(draft);
  const secureCtx = new SecureContext(ctx);
  const ended = await sites.submissions.drafts.endDraftVersionIfEmpty(
    secureCtx,
    draft,
    ctx.site.name,
  );
  if (!ended.ok) {
    return refusal(409, ended.message);
  }
  return removed;
}

async function userCanAddFiles(ctx: Context, draft: FormDraft): Promise<boolean> {
  if (!userCanUpload(ctx)) {
    return false;
  }
  return sites.submissions.drafts.userCanAddVersion(new SecureContext(ctx), draft.workId);
}

export async function loadConfirmedUpload(
  ctx: Context,
  draft: FormDraft,
  filesStep: FilesStepConfig,
): Promise<NewWorkUploadData> {
  const canAddFiles = await userCanAddFiles(ctx, draft);
  if (!canAddFiles) {
    return { addedPaths: [] };
  }
  const refused = await sites.submissions.drafts.draftVersionRefusal(draft);
  if (refused) {
    return { uploadNote: refused, addedPaths: [] };
  }
  const work = await findDraftWork(draft);
  const details = await loadWorkUploadDetails(new SecureContext(ctx), work);
  return {
    uploadDetails: { ...details, cdnKey: sites.submissions.drafts.newVersionCdnKey(draft) },
    uploadConfig: newWorkUploadConfig(filesStep),
    addedPaths: [],
  };
}

export async function loadNewVersionUpload(
  ctx: Context,
  draft: FormDraft,
  filesStep: FilesStepConfig,
): Promise<NewWorkUploadData> {
  const work = await findDraftWork(draft);
  const addedPaths = sites.submissions.drafts.addedFilePaths(work);
  const canAddFiles = await userCanAddFiles(ctx, draft);
  if (!canAddFiles) {
    return { addedPaths };
  }
  const uploadDetails = await loadWorkUploadDetails(new SecureContext(ctx), work);
  return { uploadDetails, uploadConfig: newWorkUploadConfig(filesStep), addedPaths };
}

async function putBackUnlessSubmitted(draft: FormDraft, markerKey: string) {
  const returned = await sites.submissions.drafts.dbReturnUnsubmittedVersionToDraft(
    draft.work_version_id,
    draft.id,
  );
  if (!returned) {
    await dropStartMarker(draft.work_version_id, markerKey);
  }
}

function logKeptMarker(error: unknown) {
  console.error('[submission-draft] start marker kept on a submitted version', error);
}

async function confirmAndSubmit(
  ctx: SecureContext,
  draft: FormDraft,
  { siteName, submitDraft }: NewVersionSubmit,
): Promise<StepCheck> {
  const confirmed = await confirmWorkVersion(
    ctx,
    { workId: draft.workId, workVersionId: draft.work_version_id },
    {},
  );
  if (!confirmed.ok) {
    return { ok: false, message: confirmed.message };
  }
  const markerKey = siteSubmissionMetadataKey(siteName);
  const submitted = await submitDraft().catch(async (error: unknown) => {
    await putBackUnlessSubmitted(draft, markerKey);
    throw error;
  });
  if (!submitted.ok) {
    await putBackUnlessSubmitted(draft, markerKey);
    return submitted;
  }
  await dropStartMarker(draft.work_version_id, markerKey).catch(logKeptMarker);
  return submitted;
}

type NewVersionSubmit = { siteName: string; submitDraft: () => Promise<StepCheck> };

type NewVersionSent = { ok: true; backToFiles: boolean } | { ok: false; message: string };

export async function submitOnNewVersion(
  ctx: SiteContextWithUser,
  draft: FormDraft,
  submitDraft: () => Promise<StepCheck>,
): Promise<NewVersionSent> {
  const canAddFiles = await userCanAddFiles(ctx, draft);
  if (!canAddFiles) {
    return { ok: false, message: NO_UPLOAD };
  }
  const secureCtx = new SecureContext(ctx);
  const siteName = ctx.site.name;
  const ended = await sites.submissions.drafts.endDraftVersionIfEmpty(secureCtx, draft, siteName);
  if (!ended.ok) {
    return ended;
  }
  if (ended.ended) {
    return { ok: true, backToFiles: true };
  }
  const submitted = await confirmAndSubmit(secureCtx, draft, { siteName, submitDraft });
  if (!submitted.ok) {
    return submitted;
  }
  return { ok: true, backToFiles: false };
}
