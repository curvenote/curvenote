import {
  SecureContext,
  sites,
  type Context,
  type SiteContextWithUser,
} from '@curvenote/scms-server';
import {
  canStartFromUpload,
  findFilesStep,
  getFormTemplate,
  stepAfterConfirm,
  withNewWorkSteps,
  type DraftForm,
  type DraftFormStep,
  type FilesStepConfig,
} from '@curvenote/scms-core';
import { extensions } from '../../../extensions/client';
import { loadWorkUploadDetails } from '../works.$workId.upload.$workVersionId/loadWorkUploadDetails.server';
import { handleWorkVersionEdit } from '../works.$workId.upload.$workVersionId/workVersionEdit.server';
import {
  FILES_CANT_CHANGE,
  findDraftWork,
  NO_UPLOAD,
  refusal,
  RELOAD_PAGE,
  userCanUpload,
  type NewWorkUploadData,
} from './draftUploads.server';
import {
  loadConfirmedUpload,
  loadNewVersionUpload,
  removeAddedFile,
  stageOnNewVersion,
} from './newVersionDraft.server';
import { newWorkUploadConfig } from './newWorkUploadConfig.server';

type FormDraft = sites.submissions.drafts.FormDraft;

const UPLOAD_EDIT_INTENTS = [
  'stage',
  'complete',
  'remove',
  'fetch-previews',
  'fetch-preview-figures',
  'extract-metadata',
  'clear-extracted-metadata',
] as const;

type UploadEditIntent = (typeof UPLOAD_EDIT_INTENTS)[number];

export function isUploadEditIntent(intent: unknown): intent is UploadEditIntent {
  return UPLOAD_EDIT_INTENTS.some((known) => known === intent);
}

type DraftFormSource = Pick<FormDraft, 'stamp' | 'workVersionDraft' | 'workConfirmedVersions'>;

function formTemplate(ctx: Context, draft: DraftFormSource) {
  return getFormTemplate(ctx.$config, extensions, draft.stamp.template);
}

export function draftForm(ctx: Context, draft: DraftFormSource): DraftForm | undefined {
  const template = formTemplate(ctx, draft);
  const lane = sites.submissions.drafts.draftLane(draft);
  if (!template || lane !== 'new-work' || !canStartFromUpload(template)) {
    return template;
  }
  return withNewWorkSteps(template);
}

export async function handleUploadEdit(ctx: SiteContextWithUser, draft: FormDraft, form: FormData) {
  if (!userCanUpload(ctx)) {
    return refusal(403, NO_UPLOAD);
  }
  const intent = form.get('intent');
  const edit = (onDraft: FormDraft) => editUploads(ctx, onDraft, form);
  switch (sites.submissions.drafts.draftLane(draft)) {
    case 'confirmed':
      if (intent !== 'stage') {
        return refusal(403, FILES_CANT_CHANGE);
      }
      return stageOnNewVersion(ctx, draft, edit);
    case 'new-version':
      if (intent === 'remove') {
        return removeAddedFile(ctx, draft, { path: form.get('path'), edit });
      }
      return edit(draft);
    case 'new-work':
      return edit(draft);
  }
}

async function editUploads(ctx: Context, draft: FormDraft, form: FormData) {
  const template = draftForm(ctx, draft);
  if (!template) {
    return refusal(400, RELOAD_PAGE);
  }
  const filesStep = findFilesStep(template);
  if (!filesStep) {
    return refusal(400, RELOAD_PAGE);
  }
  return handleWorkVersionEdit(
    new SecureContext(ctx),
    {
      workId: draft.workId,
      workVersionId: draft.work_version_id,
      uploadConfig: newWorkUploadConfig(filesStep),
    },
    form,
  );
}

async function loadNewWorkUpload(
  ctx: Context,
  draft: FormDraft,
  filesStep: FilesStepConfig,
): Promise<NewWorkUploadData> {
  const work = await findDraftWork(draft);
  const uploadDetails = await loadWorkUploadDetails(new SecureContext(ctx), work);
  return { uploadDetails, uploadConfig: newWorkUploadConfig(filesStep), addedPaths: [] };
}

export async function loadDraftUpload(
  ctx: Context,
  draft: FormDraft,
  template: DraftForm,
): Promise<NewWorkUploadData> {
  const filesStep = findFilesStep(template);
  if (!filesStep) {
    return { addedPaths: [] };
  }
  switch (sites.submissions.drafts.draftLane(draft)) {
    case 'new-work':
      return loadNewWorkUpload(ctx, draft, filesStep);
    case 'new-version':
      return loadNewVersionUpload(ctx, draft, filesStep);
    case 'confirmed':
      return loadConfirmedUpload(ctx, draft, filesStep);
  }
}

type SavedStep = { step: DraftFormStep; index: number };

export function nextStepIndex(ctx: Context, draft: FormDraft, { step, index }: SavedStep): number {
  const template = formTemplate(ctx, draft);
  if (step.type !== 'details' || !template) {
    return index + 1;
  }
  return stepAfterConfirm(template);
}
