import type { StorageBackend } from './backend.server.js';
import { KnownBuckets } from './constants.server.js';
import { File } from './file.server.js';
import type { UploadFileInfo, UploadStagingDTO, FileUploadResponse } from '@curvenote/common';
import pLimit from 'p-limit';
import { uuidv7 as uuid } from 'uuidv7';

export async function stageFilesForUpload(
  backend: StorageBackend,
  files: UploadFileInfo[],
  userId: string,
  // a client staging a capped files array over several requests passes the key the first
  // request minted back on the next ones, so the whole deploy commits under one key
  cdnKey?: string,
): Promise<UploadStagingDTO> {
  const limit = pLimit(backend.concurrency);

  // TODO: encountering 2 files with the same md5 causes fatal errors

  const targets: (UploadFileInfo | FileUploadResponse)[] = await Promise.all(
    files.map(async (info) =>
      limit(async () => {
        const stored_path = `${userId}/${info.md5}`;
        const stored = new File(backend, stored_path, KnownBuckets.hashstore);
        if (await stored.exists()) {
          return info;
        } else {
          const uploadResult = await stored.signUpload({ content_type: info.content_type });
          return {
            ...info,
            signed_url: uploadResult.url,
            upload: {
              url: uploadResult.url,
              protocol: uploadResult.protocol,
              ...(uploadResult.headers ? { headers: uploadResult.headers } : {}),
            },
          };
        }
      }),
    ),
  );

  const cached = (targets as FileUploadResponse[]).filter((t) => !t.signed_url);
  const upload = (targets as FileUploadResponse[]).filter((t) => !!t.signed_url);

  return {
    cdnKey: cdnKey ?? uuid(),
    cached_items: cached,
    upload_items: upload,
  };
}
