import { ensureTrailingSlash, httpError } from '@curvenote/scms-core/server';
import type { Context } from './context.server.js';
import { getPrismaClient } from './prisma.server.js';
import { signSubmissionAssets } from './sign.private.server.js';
import { File, Folder, KnownBuckets, StorageBackend } from './storage/index.js';
import { checkStagedUpload, verifiedStagedCopy } from './uploads/verify.server.js';

/**
 * A submission's own files (its SEO thumbnail and banner, and more later) live under one
 * prefix per submission, `sub/<submissionId>/`, in both buckets:
 *
 * - the private bucket always has them;
 * - the public bucket has a copy while any of the submission's versions is PUBLISHED.
 *
 * The PUBLISH job copies the prefix to `pub`, the UNPUBLISH job removes it once no published
 * version is left, and `syncSubmissionAssets` puts `pub` right from the database anywhere
 * else.
 */
export function submissionAssetsPrefix(submissionId: string) {
  return `sub/${submissionId}/`;
}

/** Where an asset is stored: `sub/<submissionId>/<md5>/<name>`. */
export function submissionAssetPath(submissionId: string, md5: string, name: string) {
  return `${submissionAssetsPrefix(submissionId)}${md5}/${name}`;
}

/** Whether a storage path is one of this submission's assets. */
export function isSubmissionAssetPath(path: string, submissionId: string) {
  const prefix = submissionAssetsPrefix(submissionId);
  return path.length > prefix.length && path.startsWith(prefix) && !path.split('/').includes('..');
}

/**
 * The address of a submission's asset. A published version's readers get the public CDN;
 * anyone else gets the private CDN, signed for the submission's prefix.
 */
export function submissionAssetUrl(
  ctx: Context,
  submissionId: string,
  path: string,
  opts: { published: boolean },
) {
  const buckets = ctx.$config.api.knownBucketInfoMap;
  if (opts.published) return `${ensureTrailingSlash(buckets.pub.cdn)}${path}`;
  const query = signSubmissionAssets(ctx, submissionId);
  return `${ensureTrailingSlash(buckets.prv.cdn)}${path}${query ? `?${query}` : ''}`;
}

/**
 * The private copy's address, for SCMS's own pages, whatever the submission's state. On
 * Google Cloud that's the private CDN with the prefix signature. Other storage (S3, Azure,
 * MinIO locally) can't check that signature at its CDN, so it gets the provider's signed
 * read URL instead. Undefined when the file isn't there.
 */
export async function privateSubmissionAssetUrl(
  ctx: Context,
  submissionId: string,
  path: string,
): Promise<string | undefined> {
  const backend = new StorageBackend(ctx, [KnownBuckets.prv]);
  if (backend.provider.type === 'gcs') {
    return submissionAssetUrl(ctx, submissionId, path, { published: false });
  }
  try {
    return await new File(backend, path, KnownBuckets.prv).sign();
  } catch (error) {
    console.warn('[submission-assets] no private copy to sign', { path, error });
    return undefined;
  }
}

/** The asset's bytes, from the private copy. */
export async function readSubmissionAsset(ctx: Context, path: string): Promise<ArrayBuffer> {
  const backend = new StorageBackend(ctx, [KnownBuckets.prv]);
  const buffer = await new File(backend, path, KnownBuckets.prv).download();
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  ) as ArrayBuffer;
}

/** Whether the asset has a private copy. */
export async function submissionAssetExists(ctx: Context, path: string) {
  const backend = new StorageBackend(ctx, [KnownBuckets.prv]);
  return new File(backend, path, KnownBuckets.prv).exists();
}

export async function submissionHasPublishedVersion(submissionId: string) {
  const prisma = await getPrismaClient();
  const published = await prisma.submissionVersion.count({
    where: { submission_id: submissionId, status: 'PUBLISHED' },
  });
  return published > 0;
}

/**
 * Store a file the user staged in the hashstore (`<userId>/<md5>`) as one of the submission's
 * assets: in the private bucket, and in the public one too while a version is published.
 * Returns its storage path.
 */
export async function storeSubmissionAsset(
  ctx: Context,
  submissionId: string,
  // size and content_type are optional so a caller on the legacy { md5, name } shape still
  // compiles: the md5 of the staged bytes is always verified, the rest only when declared
  file: { md5: string; name: string; size?: number; content_type?: string },
) {
  if (!ctx.user?.id) throw new Error('Storing a submission asset needs a signed-in user');
  const backend = new StorageBackend(ctx, [
    KnownBuckets.hashstore,
    KnownBuckets.prv,
    KnownBuckets.pub,
  ]);
  const path = submissionAssetPath(submissionId, file.md5, file.name);
  const staged = new File(backend, `${ctx.user.id}/${file.md5}`, KnownBuckets.hashstore);
  // The staged object is content-addressed by client claim: what was uploaded must match the
  // declared size and md5 before it is stored under that digest. A bad object is dropped so a
  // later stage signs a fresh PUT instead of returning it as already cached.
  const check = await checkStagedUpload(staged, {
    path: file.name,
    md5: file.md5,
    size: file.size,
    content_type: file.content_type,
  });
  if (check.status === 'missing') {
    throw httpError(422, 'Staged upload is missing', { path: file.name });
  }
  if (check.status === 'mismatch') {
    await staged.delete().catch(() => undefined);
    throw httpError(422, `Staged upload failed verification: ${check.field} does not match`, {
      path: file.name,
      ...check,
    });
  }
  // The staged object could be re-uploaded between the check and this copy: the bytes are
  // staged through a private intermediate and verified, so `path` — live or fresh — only
  // ever receives proven bytes; a swapped staged object fails the store without touching it
  const stored = await verifiedStagedCopy(staged, new File(backend, path, KnownBuckets.prv), {
    path: file.name,
    content_type: file.content_type,
    md5: file.md5,
    size: file.size,
  });
  // The declared type is what is served; the staged object's stored type can differ
  if (file.content_type !== undefined) {
    await stored.setContentType(file.content_type);
  }
  if (await submissionHasPublishedVersion(submissionId)) {
    const published = await stored.copy(path, KnownBuckets.pub);
    if (file.content_type !== undefined) {
      await published.setContentType(file.content_type).catch(() => undefined);
    }
  }
  return path;
}

/** Delete one asset from both buckets. Paths outside the submission's prefix are left alone. */
export async function removeSubmissionAsset(ctx: Context, submissionId: string, path: string) {
  if (!isSubmissionAssetPath(path, submissionId)) return;
  const backend = new StorageBackend(ctx, [KnownBuckets.prv, KnownBuckets.pub]);
  await Promise.all(
    [KnownBuckets.prv, KnownBuckets.pub].map((bucket) => new File(backend, path, bucket).delete()),
  );
}

/** Copy the submission's assets to the public bucket. Nothing to do when it has none. */
export async function copySubmissionAssetsToPublic(backend: StorageBackend, submissionId: string) {
  const prefix = submissionAssetsPrefix(submissionId);
  const folder = new Folder(backend, prefix, KnownBuckets.prv);
  if (!(await folder.exists())) return false;
  await folder.copy({ bucket: KnownBuckets.pub, path: prefix });
  return true;
}

/** Remove the submission's assets from the public bucket. The private copy stays. */
export async function removeSubmissionAssetsFromPublic(
  backend: StorageBackend,
  submissionId: string,
) {
  const folder = new Folder(backend, submissionAssetsPrefix(submissionId), KnownBuckets.pub);
  if (!(await folder.exists())) return false;
  await folder.delete();
  return true;
}

/**
 * Make the public bucket match the database: the submission's assets are there while one of
 * its versions is PUBLISHED, and not otherwise. Safe to run any number of times.
 */
export async function syncSubmissionAssets(backend: StorageBackend, submissionId: string) {
  if (await submissionHasPublishedVersion(submissionId)) {
    return copySubmissionAssetsToPublic(backend, submissionId);
  }
  return removeSubmissionAssetsFromPublic(backend, submissionId);
}

/** Delete all of a submission's assets from both buckets, when the submission goes. */
export async function deleteSubmissionAssets(backend: StorageBackend, submissionId: string) {
  const prefix = submissionAssetsPrefix(submissionId);
  await Promise.all(
    [KnownBuckets.prv, KnownBuckets.pub].map((bucket) =>
      new Folder(backend, prefix, bucket).delete(),
    ),
  );
}
