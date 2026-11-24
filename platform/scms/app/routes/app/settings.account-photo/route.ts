import type { ActionFunctionArgs } from 'react-router';
import { data } from 'react-router';
import { FILE_UPLOAD_INTENTS, scopes } from '@curvenote/scms-core';
import { uploadsStage, withAppScopedContext } from '@curvenote/scms-server';
import { PHOTO_ORIGINAL_UPLOAD, PHOTO_UPLOAD } from '../../../lib/profile-photo';
import { actionCompletePhotoUpload, actionRemovePhoto } from '../../../lib/profile-photo.server';

/**
 * Resource route for My Account's profile photo: JSON only, no default export, so the image
 * editor can `fetch` it and wait for the answer. It acts on the signed-in user's photo only.
 *
 *   POST /app/settings/account-photo
 *     intent=upload.stage, slot, files              -> { upload_items, cached_items, error_items }
 *       (slot: the photo's, or its original's)
 *     intent=upload.complete, slot, completedFiles[, original, framing]  -> { ok, url }
 *     intent=photo.remove                           -> { ok }
 *
 * The photo is stored in the private bucket under users/<userId>/profile/ (`app/lib/profile-photo.ts`).
 */
export async function action(args: ActionFunctionArgs) {
  const ctx = await withAppScopedContext(args, [scopes.app.settings.account.update]);
  const formData = await args.request.formData();
  const intent = formData.get('intent');
  if (intent === FILE_UPLOAD_INTENTS.uploadStage) {
    const original = formData.get('slot') === PHOTO_ORIGINAL_UPLOAD.slot;
    return uploadsStage(ctx, original ? PHOTO_ORIGINAL_UPLOAD : PHOTO_UPLOAD, formData, null);
  }
  if (intent === FILE_UPLOAD_INTENTS.uploadComplete) {
    return actionCompletePhotoUpload(ctx, formData);
  }
  if (intent === 'photo.remove') return actionRemovePhoto(ctx);
  return data({ error: { type: 'general', message: 'Unknown intent' } }, { status: 400 });
}
