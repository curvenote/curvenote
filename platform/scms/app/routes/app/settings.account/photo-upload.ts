import type { ImageUpload } from '@curvenote/image-editor';
import { FILE_UPLOAD_INTENTS, getFileMD5Hash, handleFileUpload } from '@curvenote/scms-core';
import {
  LINKED_PHOTO_UNAVAILABLE,
  PHOTO_ORIGINAL_UPLOAD,
  PHOTO_UPLOAD,
} from '../../../lib/profile-photo';

/** The resource route the photo goes through (`settings.account-photo/route.ts`). */
export const PHOTO_ENDPOINT = '/app/settings/account-photo';

type Answer = {
  ok?: boolean;
  url?: string;
  error?: { message?: string };
  error_items?: { error?: string; details?: { message?: string } }[];
  upload_items?: { signed_url: string; upload?: Parameters<typeof handleFileUpload>[4] }[];
  cached_items?: unknown[];
};

export async function postPhoto(fields: Record<string, string>): Promise<Answer> {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  const response = await fetch(PHOTO_ENDPOINT, {
    method: 'POST',
    body,
    credentials: 'same-origin',
  });
  const answer = (await response.json().catch(() => ({}))) as Answer;
  const problem =
    answer.error?.message ??
    answer.error_items?.[0]?.details?.message ??
    answer.error_items?.[0]?.error;
  if (problem) throw new Error(problem);
  if (!response.ok) throw new Error(`The upload failed (${response.status})`);
  return answer;
}

const EXTENSIONS: Record<string, string> = {
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

export async function loadLinkedPhoto(accountId: string, signal?: AbortSignal): Promise<File> {
  try {
    const response = await fetch(`${PHOTO_ENDPOINT}?account=${encodeURIComponent(accountId)}`, {
      credentials: 'same-origin',
      signal,
    });
    const type = response.headers.get('Content-Type') ?? '';
    if (!response.ok || !type.startsWith('image/')) {
      throw new Error(LINKED_PHOTO_UNAVAILABLE);
    }
    const blob = await response.blob();
    return new File([blob], `photo.${EXTENSIONS[type] ?? 'png'}`, { type });
  } catch {
    throw new Error(LINKED_PHOTO_UNAVAILABLE);
  }
}

/** Stages an image in the hashstore, in a slot, and gives back what was staged. */
async function stage(image: Blob, name: string, slot: string) {
  const file = new File([image], `${name}.${EXTENSIONS[image.type] ?? 'png'}`, {
    type: image.type,
  });
  const md5 = await getFileMD5Hash(file);
  // The server picks the stored path; this one only names the file while it's staged.
  const fileInfo = { path: file.name, md5, size: file.size, content_type: file.type };
  const staged = await postPhoto({
    intent: FILE_UPLOAD_INTENTS.uploadStage,
    slot,
    files: JSON.stringify(fileInfo),
  });
  const item = staged.upload_items?.[0];
  // Already there (the same pixels, staged before): nothing to send.
  if (item) await handleFileUpload(file, item.signed_url, file.name, () => {}, item.upload);
  else if (!staged.cached_items?.length) throw new Error('The upload wasn’t started');
  return fileInfo;
}

/**
 * Where the image editor sends a framed photo: staged in the hashstore, with the image it was
 * framed from when a new one was chosen, then stored by the server as the signed-in user's
 * photo, which also records it and its framing. Gives the editor the photo's address.
 */
export const uploadProfilePhoto: ImageUpload = async (image, info) => {
  const fileInfo = await stage(image, 'photo', PHOTO_UPLOAD.slot);
  const original = info.original
    ? await stage(await info.original(), 'original', PHOTO_ORIGINAL_UPLOAD.slot)
    : undefined;
  const stored = await postPhoto({
    intent: FILE_UPLOAD_INTENTS.uploadComplete,
    slot: PHOTO_UPLOAD.slot,
    completedFiles: JSON.stringify([fileInfo]),
    ...(original ? { original: JSON.stringify(original) } : {}),
    framing: JSON.stringify(info.framing),
    ...(info.source ? { source: info.source } : {}),
  });
  if (!stored.url) throw new Error('The photo wasn’t stored');
  return stored.url;
};
