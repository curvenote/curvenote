import { createHash, randomUUID } from 'crypto';
import { httpError } from '@curvenote/scms-core/server';
import type { UploadFileInfo } from '@curvenote/common';
import type { File } from '../storage/file.server.js';
import type { FileMetadata } from '../../modules/storage/types.js';
import type { IStorageProvider } from '../../modules/storage/provider.interface.js';

const hexMd5 = /^[a-f0-9]{32}$/i;

/**
 * The md5 of a staged object as the storage provider *computed* it at upload time:
 * - S3: the ETag of a single-part upload is the hex md5 the server computed;
 * - GCS: `md5Hash` is the base64 md5 the server computed (a client-supplied value is
 *   validated, never stored blindly); it is absent on composite objects;
 * - Azure: `contentMD5` is client-settable metadata, so it is never trusted;
 * - an ETag that is not a plain hex md5 (an S3 multipart `<hex>-<n>` ETag, or one on an
 *   SSE-KMS object) is not the object's md5 either.
 */
export function md5OfObjectMetadata(
  metadata: FileMetadata,
  providerType?: IStorageProvider['type'],
): string | undefined {
  const etag = (metadata.etag ?? '').replace(/"/g, '');
  if (hexMd5.test(etag)) return etag.toLowerCase();
  if (providerType === 'gcs' && metadata.md5Hash) {
    const hex = Buffer.from(metadata.md5Hash, 'base64').toString('hex');
    if (hexMd5.test(hex)) return hex;
  }
  return undefined;
}

async function md5OfFile(file: File): Promise<string> {
  const hash = createHash('md5');
  // decompress: false — the declared md5 binds the stored bytes; a transparent gunzip
  // would hash content the store never held
  for await (const chunk of await file.readStream({ decompress: false })) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}

/**
 * Whether an error from reading an object's metadata means the object is not there (the
 * 422 `assertExists` throws after a negative `exists()`, or a provider not-found between
 * the two reads) rather than a transient storage failure, which callers must see so a
 * retry can run.
 */
function isNotFoundError(err: unknown): boolean {
  if (err instanceof Response) return err.status === 404 || err.status === 422;
  const e = err as any;
  return (
    e?.code === 404 ||
    e?.statusCode === 404 ||
    e?.name === 'NotFound' ||
    e?.$metadata?.httpStatusCode === 404
  );
}

/**
 * What a caller declared about a staged object. `size` and `content_type` are optional so a
 * caller on the legacy shape still verifies the md5 — the check that stops a false digest
 * binding — instead of not compiling or not checking at all.
 */
export type StagedUploadInfo = Omit<UploadFileInfo, 'size' | 'content_type'> & {
  size?: number;
  content_type?: string;
};

export type StagedUploadCheck =
  | { status: 'ok'; etag?: string }
  | { status: 'missing' }
  | {
      status: 'mismatch';
      field: 'size' | 'md5';
      declared: string | number;
      actual: string | number;
    };

/**
 * Checks a staged hashstore object against what the caller declared at stage time. The object is
 * content-addressed by client claim (`<namespace>/<md5>`), so anything that lands there under a
 * false digest would poison every later read by that md5: the declared size and md5 must match what
 * was actually uploaded.
 *
 * The provider's own digest is only a fast path: whenever it cannot confirm the declared md5 (a
 * client-settable digest on Azure, a composite object on GCS, or an ETag that isn't an md5) the
 * object's bytes are hashed instead. `etag` in the `ok` result identifies the object version that
 * was checked; callers that copy the object re-read it after the copy to catch a staged object
 * swapped mid-request. A transient read failure is thrown, never reported as `missing`, so the
 * caller's retry can run.
 */
export async function checkStagedUpload(
  file: File,
  info: StagedUploadInfo,
): Promise<StagedUploadCheck> {
  let metadata: FileMetadata;
  try {
    metadata = await file.metadata();
  } catch (err) {
    if (isNotFoundError(err)) return { status: 'missing' };
    throw err;
  }
  if (info.size !== undefined && metadata.size !== info.size) {
    return { status: 'mismatch', field: 'size', declared: info.size, actual: metadata.size };
  }
  const declared = info.md5.toLowerCase();
  if (md5OfObjectMetadata(metadata, file.backend.provider.type) !== declared) {
    const actual = await md5OfFile(file);
    if (actual !== declared) {
      return { status: 'mismatch', field: 'md5', declared: info.md5, actual };
    }
  }
  return { status: 'ok', etag: metadata.etag };
}

/**
 * Copies a checked staged object to `dest` without ever putting unproven bytes at the
 * destination key: the staged bytes are first copied to an intermediate key only this
 * request knows, that intermediate is verified against the declaration, and only a proven
 * copy is written to `dest`.
 *
 * A staged object re-uploaded between `checkStagedUpload` and the copy then poisons the
 * throwaway intermediate, never the destination — so a key that was already live keeps
 * serving its existing bytes on a failed upload: the copy neither serves bytes that fail
 * verification nor leaves a 404 behind. (Copying straight to `dest` and deleting a bad
 * copy afterwards could not offer this: the delete itself breaks the key's links.)
 *
 * Returns the destination file. Throws a 422 when the intermediate cannot be proven — the
 * staged object changed mid-request — and rethrows a storage failure from either copy, so
 * a caller can tell "the bytes were wrong" from "try again". The intermediate is deleted
 * whatever happens.
 */
export async function verifiedStagedCopy(
  src: File,
  dest: File,
  info: StagedUploadInfo,
): Promise<File> {
  // The intermediate sits next to the staged object in the hashstore: a client only ever
  // gets signed PUT URLs for `<namespace>/<md5>` keys, so `<id>.pending-<uuid>` is writable
  // by the backend alone — and it is never in a bucket a CDN serves
  const pendingId = `${src.id}.pending-${randomUUID()}`;
  let pending: File | undefined;
  try {
    pending = await src.copy(pendingId);
    // The bytes that will land at dest are what is verified, so the staged object's state
    // after this point is irrelevant
    const check = await checkStagedUpload(pending, info);
    if (check.status !== 'ok') {
      throw httpError(422, 'Staged bytes could not be verified while they were copied', {
        path: info.path,
        check,
      });
    }
    return await pending.copy(dest.id, dest.bucket);
  } finally {
    await pending?.delete().catch(() => undefined);
  }
}
