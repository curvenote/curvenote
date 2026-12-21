import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { data } from 'react-router';
import { FILE_UPLOAD_INTENTS, scopes } from '@curvenote/scms-core';
import { uploadsStage, withAppScopedContext } from '@curvenote/scms-server';
import {
  LINKED_PHOTO_UNAVAILABLE,
  PHOTO_ORIGINAL_UPLOAD,
  PHOTO_UPLOAD,
} from '../../../lib/profile-photo';
import { actionCompletePhotoUpload, actionRemovePhoto } from '../../../lib/profile-photo.server';
import { fetchPicture, findLinkedPhoto } from '../../../lib/linked-photo.server';

function pictureUnavailable(status: number) {
  return new Response(LINKED_PHOTO_UNAVAILABLE, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/**
 * Resource route for My Account's profile photo: no default export, so the image editor can
 * `fetch` it and wait for the answer. It acts on the signed-in user's photo only.
 *
 *   GET /app/settings/account-photo?account=<linkedAccountId>  -> the linked account's picture
 *
 *   POST /app/settings/account-photo
 *     intent=upload.stage, slot, files              -> { upload_items, cached_items, error_items }
 *       (slot: the photo's, or its original's)
 *     intent=upload.complete, slot, completedFiles[, original, framing, source]  -> { ok, url }
 *     intent=photo.remove                           -> { ok }
 *
 * The photo is stored in the private bucket under users/<userId>/profile/ (`app/lib/profile-photo.ts`).
 */
export async function loader(args: LoaderFunctionArgs) {
  const ctx = await withAppScopedContext(args, [scopes.app.settings.account.update]);
  const id = new URL(args.request.url).searchParams.get('account');
  const account = findLinkedPhoto(ctx.user.linkedAccounts, id);
  if (!account) {
    return pictureUnavailable(404);
  }
  const result = await fetchPicture(account.urls);
  if (!result.ok) {
    console.warn(`Linked account photo unavailable (${account.provider}): ${result.reason}`);
    return pictureUnavailable(502);
  }
  const { picture } = result;
  return new Response(new Uint8Array(picture.bytes), {
    headers: {
      'Content-Type': picture.type,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  });
}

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
