import type { ActionFunctionArgs } from 'react-router';
import { data } from 'react-router';
import { FILE_UPLOAD_INTENTS, scopes } from '@curvenote/scms-core';
import { uploadsStage, withAppSiteContext } from '@curvenote/scms-server';
import {
  seoFieldForSlot,
  SEO_UPLOAD_CONFIGS,
} from '../$siteName.submissions.$submissionId.seo/seo.js';
import {
  actionCompleteSeoImageUpload,
  dbSubmissionInSite,
} from '../$siteName.submissions.$submissionId.seo/seo.server.js';

/**
 * Resource route for the SEO page's thumbnail and banner uploads: JSON only, no default
 * export, so the image editor can `fetch` it and wait for the answer.
 *
 *   POST /app/sites/:siteName/submissions/:submissionId/seo-images
 *     intent=upload.stage, slot, files              -> { upload_items, cached_items, error_items }
 *     intent=upload.complete, slot, completedFiles  -> { path, url }
 *
 * The images become the submission's own assets, under sub/<submissionId>/ in the private
 * bucket (and the public one while a version is published). The server picks the path.
 * Saving one on the submission is the SEO page's own `seo.update`, which checks the path.
 */
export async function action(args: ActionFunctionArgs) {
  const ctx = await withAppSiteContext(args, [scopes.site.submissions.update]);
  const { submissionId } = args.params;
  if (!submissionId || !(await dbSubmissionInSite(ctx.site.id, submissionId))) {
    return data({ error: { type: 'general', message: 'Submission not found' } }, { status: 404 });
  }
  const formData = await args.request.formData();
  const field = seoFieldForSlot(formData.get('slot'));
  if (!field) {
    return data({ error: { type: 'general', message: 'Unknown upload slot' } }, { status: 400 });
  }
  const intent = formData.get('intent');
  if (intent === FILE_UPLOAD_INTENTS.uploadStage) {
    // Nothing is recorded against the site or the submission while staging.
    return uploadsStage(ctx, SEO_UPLOAD_CONFIGS[field], formData, null);
  }
  if (intent === FILE_UPLOAD_INTENTS.uploadComplete) {
    return actionCompleteSeoImageUpload(ctx, submissionId, field, formData);
  }
  return data({ error: { type: 'general', message: 'Unknown intent' } }, { status: 400 });
}
