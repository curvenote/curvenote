import { data, redirect } from 'react-router';
import { findWorkByVersion, sites, userHasScope, type Context } from '@curvenote/scms-server';
import { scopes, type FileUploadConfig } from '@curvenote/scms-core';
import type { WorkUploadDetails } from '../works.$workId.upload.$workVersionId/loadWorkUploadDetails.server';

type FormDraft = sites.submissions.drafts.FormDraft;

export const RELOAD_PAGE = 'Reload the page and try again';
export const FILES_CANT_CHANGE = "This work's files can't change from its submission";
export const NO_UPLOAD = 'You do not have permission to upload files';

export function refusal(status: number, message: string) {
  return data({ error: { type: 'general', message } }, { status });
}

export function userCanUpload(ctx: Context): boolean {
  return userHasScope(ctx.user, scopes.app.works.upload);
}

export function uploadRefusalMessage(ctx: Context, draft: FormDraft): string | undefined {
  if (sites.submissions.drafts.draftLane(draft) === 'confirmed') {
    return FILES_CANT_CHANGE;
  }
  if (!userCanUpload(ctx)) {
    return NO_UPLOAD;
  }
  return undefined;
}

export async function findDraftWork(draft: FormDraft) {
  const work = await findWorkByVersion(draft.work_version_id);
  if (!work) {
    throw redirect(`/app/works/${draft.workId}`);
  }
  return work;
}

export type NewWorkUploadData = {
  uploadDetails?: WorkUploadDetails;
  uploadConfig?: Record<string, FileUploadConfig>;
  uploadNote?: string;
  addedPaths: string[];
};
