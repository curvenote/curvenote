import type { Prisma } from '@curvenote/scms-db';
import {
  safeWorkVersionJsonUpdate,
  SecureContext,
  sites,
  type SiteContextWithUser,
} from '@curvenote/scms-server';
import { getFilesForSlot, siteSubmissionMetadataKey, type StepCheck } from '@curvenote/scms-core';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { confirmWorkVersion } from '../works.$workId.upload.$workVersionId/confirmWorkVersion.server';
import { WORK_UPLOAD_CONFIGURATION } from '../works.$workId.upload.$workVersionId/uploadConfig.server';
import { parseAuthorFieldMetadata } from '../works.$workId.upload.$workVersionId/workVersionEdit.server';
import { uploadRefusalMessage } from './newWorkDraft.server';

export function hasManuscript(metadata: unknown): boolean {
  return getFilesForSlot(metadata, WORK_UPLOAD_CONFIGURATION.manuscript.slot).length > 0;
}

function manuscriptUploadCheck(metadata: unknown): StepCheck {
  if (!hasManuscript(metadata)) {
    return { ok: false, message: 'Upload your manuscript to continue' };
  }
  return { ok: true };
}

type SaveUploadStep = { submissionVersionId: string; complete: boolean };

export async function saveUploadStep(
  siteCtx: SiteContextWithUser,
  { submissionVersionId, complete }: SaveUploadStep,
): Promise<StepCheck> {
  if (!complete) {
    return { ok: true };
  }
  const draft = await sites.submissions.drafts.getOwnedFormDraft(siteCtx, submissionVersionId);
  const version = await sites.submissions.drafts.dbGetDraftWorkVersion(draft.work_version_id);
  return manuscriptUploadCheck(version.metadata);
}

function withoutKey(metadata: Prisma.JsonValue | undefined, key: string): Prisma.JsonObject | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata) || !(key in metadata)) {
    return null;
  }
  const rest = { ...metadata };
  delete rest[key];
  return rest;
}

async function dropStartMarker(workVersionId: string, markerKey: string) {
  await safeWorkVersionJsonUpdate(workVersionId, (metadata) => withoutKey(metadata, markerKey));
}

const DetailsFieldsSchema = zfd.formData({
  intent: zfd.text(z.enum(['next', 'save', 'finish-later', 'leave'])),
  authorMetadata: zfd.text(z.string().optional()),
  thumbnail: zfd.text(z.string().optional()),
});

const reloadPage: StepCheck = { ok: false, message: 'Reload the page and try again' };

type SaveDetailsStep = { submissionVersionId: string; form: FormData };

export async function saveDetailsStep(
  siteCtx: SiteContextWithUser,
  { submissionVersionId, form }: SaveDetailsStep,
): Promise<StepCheck> {
  const posted = DetailsFieldsSchema.safeParse(form);
  if (!posted.success) {
    return reloadPage;
  }
  const authorMetadata = parseAuthorFieldMetadata(posted.data.authorMetadata);
  if (posted.data.authorMetadata && !authorMetadata) {
    return reloadPage;
  }
  if (authorMetadata) {
    const saved = await sites.submissions.drafts.saveWorkFields(siteCtx, {
      submissionVersionId,
      change: { authorMetadata },
    });
    if (!saved.ok) {
      return saved;
    }
  }
  if (posted.data.intent !== 'next') {
    return { ok: true };
  }
  const draft = await sites.submissions.drafts.getOwnedFormDraft(siteCtx, submissionVersionId);
  const refused = uploadRefusalMessage(siteCtx, draft);
  if (refused) {
    return { ok: false, message: refused };
  }
  const version = await sites.submissions.drafts.dbGetDraftWorkVersion(draft.work_version_id);
  const uploaded = manuscriptUploadCheck(version.metadata);
  if (!uploaded.ok) {
    return uploaded;
  }
  if (!version.title?.trim()) {
    return { ok: false, message: 'Add a title to continue' };
  }
  const confirmed = await confirmWorkVersion(
    new SecureContext(siteCtx),
    { workId: draft.workId, workVersionId: draft.work_version_id },
    { authorMetadata: authorMetadata ?? undefined, thumbnail: posted.data.thumbnail },
  );
  if (!confirmed.ok) {
    return { ok: false, message: confirmed.message };
  }
  await dropStartMarker(draft.work_version_id, siteSubmissionMetadataKey(siteCtx.site.name));
  return { ok: true };
}
