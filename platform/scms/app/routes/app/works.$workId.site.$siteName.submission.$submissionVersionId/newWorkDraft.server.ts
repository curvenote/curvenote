import { data, redirect } from 'react-router';
import {
  findWorkByVersion,
  SecureContext,
  userHasScope,
  type Context,
  type sites,
} from '@curvenote/scms-server';
import {
  canStartFromUpload,
  findFilesStep,
  getFormTemplate,
  scopes,
  stepAfterConfirm,
  withNewWorkSteps,
  type DraftForm,
  type DraftFormStep,
  type FileUploadConfig,
} from '@curvenote/scms-core';
import { extensions } from '../../../extensions/client';
import {
  loadWorkUploadDetails,
  type WorkUploadDetails,
} from '../works.$workId.upload.$workVersionId/loadWorkUploadDetails.server';
import { handleWorkVersionEdit } from '../works.$workId.upload.$workVersionId/workVersionEdit.server';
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

function formTemplate(ctx: Context, draft: FormDraft) {
  return getFormTemplate(ctx.$config, extensions, draft.stamp.template);
}

export function draftForm(ctx: Context, draft: FormDraft): DraftForm | undefined {
  const template = formTemplate(ctx, draft);
  if (!template || !draft.workVersionDraft || !canStartFromUpload(template)) {
    return template;
  }
  return withNewWorkSteps(template);
}

const RELOAD_PAGE = 'Reload the page and try again';

function refusal(status: number, message: string) {
  return data({ error: { type: 'general', message } }, { status });
}

export function uploadRefusalMessage(ctx: Context, draft: FormDraft): string | undefined {
  if (!draft.workVersionDraft) {
    return "This work's files can't change from its submission";
  }
  if (!userHasScope(ctx.user, scopes.app.works.upload)) {
    return 'You do not have permission to upload files';
  }
  return undefined;
}

export async function handleUploadEdit(ctx: Context, draft: FormDraft, form: FormData) {
  const refused = uploadRefusalMessage(ctx, draft);
  if (refused) {
    return refusal(403, refused);
  }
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

type NewWorkUploadData = {
  uploadDetails?: WorkUploadDetails;
  uploadConfig?: Record<string, FileUploadConfig>;
};

export async function loadNewWorkUpload(
  ctx: Context,
  draft: FormDraft,
  template: DraftForm,
): Promise<NewWorkUploadData> {
  if (!draft.workVersionDraft) {
    return {};
  }
  const filesStep = findFilesStep(template);
  if (!filesStep) {
    return {};
  }
  const work = await findWorkByVersion(draft.work_version_id);
  if (!work) {
    throw redirect(`/app/works/${draft.workId}`);
  }
  const uploadDetails = await loadWorkUploadDetails(new SecureContext(ctx), work);
  return { uploadDetails, uploadConfig: newWorkUploadConfig(filesStep) };
}

type SavedStep = { step: DraftFormStep; index: number };

export function nextStepIndex(ctx: Context, draft: FormDraft, { step, index }: SavedStep): number {
  const template = formTemplate(ctx, draft);
  if (step.type !== 'details' || !template) {
    return index + 1;
  }
  return stepAfterConfirm(template);
}
