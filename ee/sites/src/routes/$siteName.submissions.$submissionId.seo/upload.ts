import type { ImageUpload } from '@curvenote/image-editor';
import { FILE_UPLOAD_INTENTS, getFileMD5Hash, handleFileUpload } from '@curvenote/scms-core';
import { SEO_UPLOAD_CONFIGS } from './seo.js';

type UploadAnswer = {
  error?: { message?: string };
  error_items?: { error?: string; details?: { message?: string } }[];
  upload_items?: {
    signed_url: string;
    md5: string;
    upload?: Parameters<typeof handleFileUpload>[4];
  }[];
  cached_items?: { md5: string }[];
  /** Complete: where the server stored the image, and the private copy's address. */
  path?: string;
  url?: string;
};

async function post(endpoint: string, fields: Record<string, string>): Promise<UploadAnswer> {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  const response = await fetch(endpoint, { method: 'POST', body, credentials: 'same-origin' });
  const answer = (await response.json().catch(() => ({}))) as UploadAnswer;
  const problem =
    answer.error?.message ??
    answer.error_items?.[0]?.details?.message ??
    answer.error_items?.[0]?.error;
  if (problem) throw new Error(problem);
  if (!response.ok) throw new Error(`The upload failed (${response.status})`);
  return answer;
}

/**
 * Where the image editor sends a framed thumbnail or banner: staged in the hashstore, then
 * stored by the server as one of the submission's assets (`sub/<submissionId>/…`). Gives the
 * editor the private copy's address to show, and tells `onStored` which storage path that
 * address belongs to, for `seo.update` to save.
 */
export function seoImageUpload({
  endpoint,
  field,
  onStored,
}: {
  /** The `seo-images` resource route. */
  endpoint: string;
  field: 'thumbnail' | 'banner';
  onStored: (stored: { path: string; src: string }) => void;
}): ImageUpload {
  const { slot } = SEO_UPLOAD_CONFIGS[field];
  return async (image, info) => {
    const ext = info.type === 'image/webp' ? 'webp' : 'png';
    const file = new File([image], `${field}.${ext}`, { type: info.type });
    const md5 = await getFileMD5Hash(file);
    // The server picks the stored path; this one only names the file while it's staged.
    const fileInfo = { path: file.name, md5, size: file.size, content_type: file.type };
    const staged = await post(endpoint, {
      intent: FILE_UPLOAD_INTENTS.uploadStage,
      slot,
      files: JSON.stringify(fileInfo),
    });
    const item = staged.upload_items?.[0];
    // Already there (the same pixels, staged before): nothing to send.
    if (item) await handleFileUpload(file, item.signed_url, file.name, () => {}, item.upload);
    else if (!staged.cached_items?.length) throw new Error('The upload wasn’t started');
    const stored = await post(endpoint, {
      intent: FILE_UPLOAD_INTENTS.uploadComplete,
      slot,
      completedFiles: JSON.stringify([fileInfo]),
    });
    if (!stored.path) throw new Error('The image wasn’t stored');
    const src = stored.url ?? stored.path;
    onStored({ path: stored.path, src });
    return src;
  };
}
