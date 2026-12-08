import { formatDate } from '@curvenote/common';
import { data as dataResponse } from 'react-router';
import type { UploadFileInfo } from '@curvenote/common';
import { safeWorkVersionJsonUpdate, safeSiteDataUpdate } from '../occ.server.js';
import { TrackEvent, coerceToObject, generateUniqueFileLabel } from '@curvenote/scms-core/server';
import { makeDefaultWorkVersionMetadata } from '../../schemas/work-version/index.js';
import type { FileMetadataSection, FileUploadConfig } from '@curvenote/scms-core';
import pLimit from 'p-limit';
import { File } from '../storage/file.server.js';
import { KnownBuckets } from '../storage/constants.server.js';
import { StorageBackend } from '../storage/backend.server.js';
import type { SiteContext } from '../context.site.server.js';
import type { WorkContext } from '../context.work.server.js';
import { getPrismaClient } from '../prisma.server.js';
import { destinationUnder, isHexMd5 } from './commitAccess.server.js';
import { checkStagedUpload, verifiedStagedCopy } from './verify.server.js';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function refusal(status: number, message: string, details?: Record<string, unknown>) {
  return dataResponse({ error: { type: 'general', message, details } }, { status });
}

/**
 * Copies the caller's staged objects to the paths the form names, each of which must be a file
 * under `destinationPrefix/`: the work version's `cdn_key`, or the site's own
 * folder. A path outside it, or an `md5` that is not a hex digest, refuses the whole request (400)
 * before anything is copied or recorded.
 */
async function uploadsComplete(
  ctx: WorkContext | SiteContext,
  uploadConfig: FileUploadConfig | undefined,
  formData: FormData,
  destinationPrefix: string,
  targetBucket: KnownBuckets,
  buckets: KnownBuckets[],
  updateMetadata: (successfullyCopied: UploadFileInfo[], slot: string) => Promise<void>,
  trackingData: Record<string, any>,
) {
  const completedFilesData = JSON.parse(formData.get('completedFiles') as string);

  const slot = formData.get('slot') as string;

  // A caller still on the pre-config signature passes no uploadConfig; it gets no slot match
  // and no slot restrictions — the staged bytes are still verified below
  if (uploadConfig !== undefined && uploadConfig.slot !== slot) {
    return refusal(400, 'Slot does not match upload configuration', {
      configuredSlot: uploadConfig.slot,
      slot,
    });
  }

  const completedFiles = Array.isArray(completedFilesData)
    ? completedFilesData.filter(
        (item): item is UploadFileInfo =>
          typeof item === 'object' &&
          item !== null &&
          typeof item.path === 'string' &&
          typeof item.content_type === 'string' &&
          typeof item.md5 === 'string' &&
          typeof item.size === 'number',
      )
    : [];

  for (const file of completedFiles) {
    // The md5 names the staged object, under the caller's own prefix in the hashstore
    if (!isHexMd5(file.md5)) {
      return refusal(400, 'md5 must be a hex digest', { path: file.path });
    }
    // A size is a byte count the copy verifies against the stored object
    if (!Number.isInteger(file.size) || file.size < 0) {
      return refusal(400, 'size must be a non-negative integer', { path: file.path });
    }
    try {
      destinationUnder(destinationPrefix, file.path);
    } catch {
      return refusal(400, `Invalid upload path: ${JSON.stringify(file.path)}`, {
        path: file.path,
      });
    }
  }

  // The declared content type is applied to the copy — it is what the CDN serves — so it must
  // pass the same slot restrictions stage enforced, or stage `image/png` + complete `text/html`
  // would serve HTML from a slot that only allows images. Same for the slot's size cap.
  const copyErrors: { path: string; error: string }[] = [];
  const { mimeTypes: slotMimeTypes, maxSize: slotMaxSize } = uploadConfig ?? {};
  for (const file of completedFiles) {
    if (slotMimeTypes !== undefined && !slotMimeTypes.includes(file.content_type)) {
      copyErrors.push({
        path: file.path,
        error: 'Invalid file type',
      });
    } else if (slotMaxSize !== undefined && file.size > slotMaxSize) {
      copyErrors.push({
        path: file.path,
        error: 'File size too large',
      });
    }
  }
  const filesToCopy = completedFiles.filter(
    (file) => !copyErrors.some((e) => e.path === file.path),
  );

  // Copy files from hashstore to target bucket
  const backend = new StorageBackend(ctx, buckets);

  const limit = pLimit(5);
  const successfullyCopied: UploadFileInfo[] = [];

  await Promise.all(
    filesToCopy.map((file) =>
      limit(async () => {
        // The path in file.path is the requested storage path in the persistent bucket.
        // the hashstore path is a combination of the uploading user's id and the md5 hash of the file.
        const srcPath = `${ctx.user?.id}/${file.md5}`;
        const src = new File(backend, srcPath, KnownBuckets.hashstore);
        const destPath = file.path;
        let lastError: any = null;
        for (let retry = 0; retry < 3; retry++) {
          const dest = new File(backend, destPath, targetBucket);
          let destWasLive = true;
          let copied: File | null = null;
          try {
            // The staged object is content-addressed by client claim: what was uploaded must
            // match the declared size and md5 before it is copied into a used key. A bad
            // object is dropped so a later stage can re-upload it under the same md5. The
            // check throws on a transient storage error, so it sits inside the retry: the
            // same one the copy gets, so one file's blip can't reject the whole request.
            const check = await checkStagedUpload(src, file);
            if (check.status !== 'ok') {
              if (check.status === 'mismatch') await src.delete().catch(() => undefined);
              copyErrors.push({
                path: file.path,
                error:
                  check.status === 'missing'
                    ? 'Staged upload is missing'
                    : `Staged upload failed verification: ${check.field} does not match`,
              });
              return;
            }
            destWasLive = await dest.exists();
            // The staged object could be re-uploaded between the check and this copy:
            // verifiedStagedCopy stages the bytes through a private intermediate and
            // verifies it, so this key — live or fresh — only ever receives proven bytes;
            // a swapped staged object fails the file without touching it
            copied = await verifiedStagedCopy(src, dest, file);
            // The declared type is what the CDN serves; the staged object's stored type can
            // differ (two files in one upload may share bytes but declare different types)
            await copied.setContentType(file.content_type);
            successfullyCopied.push(file);
            return;
          } catch (err) {
            // A copy this request wrote must not stay at a fresh key when its write fails;
            // a live key is left alone — the object may already serve the verified bytes
            if (!destWasLive) await copied?.delete().catch(() => undefined);
            lastError = err;
            if (retry < 2) {
              await sleep(100);
            }
          }
        }
        copyErrors.push({ path: file.path, error: lastError?.message || 'Unknown error' });
      }),
    ),
  );

  try {
    await updateMetadata(successfullyCopied, slot);

    const errorItems = copyErrors.map(({ path, error }) => ({ path, error, details: {} }));
    if (errorItems.length > 0) {
      console.warn('uploadsComplete: one or more file copies failed', {
        slot,
        targetBucket,
        attemptedCount: completedFiles.length,
        successCount: successfullyCopied.length,
        errorCount: errorItems.length,
        errors: errorItems,
      });
    } else {
      console.info('uploadsComplete: all files copied successfully', {
        slot,
        targetBucket,
        copiedCount: successfullyCopied.length,
      });
    }

    await ctx.trackEvent(TrackEvent.FILES_UPLOADED, {
      slot,
      ...trackingData,
      fileCount: completedFiles.length,
      totalSize: completedFiles.reduce((sum, file) => sum + file.size, 0),
      fileTypes: [...new Set(completedFiles.map((f) => f.content_type))],
      successCount: completedFiles.length - errorItems.length,
      errorCount: errorItems.length,
      success: errorItems.length === 0,
    });

    if (errorItems.length > 0) {
      return { success: false, items: completedFiles, error_items: errorItems };
    }
    return { success: true, items: completedFiles };
  } catch (error) {
    console.error(error);
    return dataResponse(
      {
        error: {
          type: 'general',
          message: 'Failed to complete uploads',
          items: completedFiles,
          details: { slot, error },
        },
      },
      { status: 500 },
    );
  }
}

/**
 * Helper function to add uploaded file info to metadata
 */
function finalizeFileMetadata(
  metadata: FileMetadataSection,
  uploadedFiles: UploadFileInfo[],
  slot: string,
) {
  // Collect existing labels for uniqueness check
  const existingLabels = new Set<string>();
  if (!metadata.files) {
    metadata.files = {};
  }
  const files = metadata.files;
  Object.values(files).forEach((file: any) => {
    if (file.label) {
      existingLabels.add(file.label);
    }
  });

  // Only update metadata for successfully copied files
  uploadedFiles.forEach((file: UploadFileInfo & { label?: string }, index: number) => {
    const filePath = file.path;
    if (!files[filePath]) {
      const fileName = filePath.split('/').pop() || '';

      // Use provided label if available, otherwise generate one
      let finalLabel: string;
      if (file.label && !existingLabels.has(file.label)) {
        finalLabel = file.label;
      } else {
        finalLabel = generateUniqueFileLabel(fileName, existingLabels);
      }

      // Add the new label to the set to prevent conflicts with subsequent files
      existingLabels.add(finalLabel);

      // Get the next order number for this slot (allowing gaps for future manual reordering)
      const existingFilesInSlot = Object.values(files).filter((f: any) => f.slot === slot);
      const maxOrder =
        existingFilesInSlot.length > 0
          ? Math.max(...existingFilesInSlot.map((f: any) => f.order ?? 0))
          : 0;
      const nextOrder = maxOrder + 1 + index;

      files[filePath] = {
        name: fileName,
        size: file.size,
        type: file.content_type,
        path: filePath,
        uploadDate: formatDate(),
        slot,
        md5: file.md5,
        label: finalLabel,
        order: nextOrder,
      };
    }
  });
  return metadata;
}

export function workVersionUploadsComplete(
  ctx: WorkContext,
  formData: FormData,
  workVersionId: string,
  cdn: string,
): ReturnType<typeof uploadsComplete>;
export function workVersionUploadsComplete(
  ctx: WorkContext,
  uploadConfig: FileUploadConfig,
  formData: FormData,
  workVersionId: string,
  cdn: string,
): ReturnType<typeof uploadsComplete>;
export async function workVersionUploadsComplete(
  ctx: WorkContext,
  configOrFormData: FileUploadConfig | FormData,
  formDataOrVersionId: FormData | string,
  versionIdOrCdn: string,
  cdn?: string,
) {
  const withoutConfig = configOrFormData instanceof FormData;
  const uploadConfig = withoutConfig ? undefined : configOrFormData;
  const formData = (withoutConfig ? configOrFormData : formDataOrVersionId) as FormData;
  const workVersionId = (withoutConfig ? formDataOrVersionId : versionIdOrCdn) as string;
  const resolvedCdn = (withoutConfig ? versionIdOrCdn : cdn) as string;
  const prisma = await getPrismaClient();
  const version = await prisma.workVersion.findUnique({
    where: { id: workVersionId },
    select: { work_id: true, cdn_key: true },
  });
  if (!version || version.work_id !== ctx.work.id) {
    return refusal(404, 'Work version not found', { workVersionId });
  }
  if (!version.cdn_key) {
    return refusal(422, 'Work version has no cdn_key', { workVersionId });
  }
  const backend = new StorageBackend(ctx, [
    KnownBuckets.hashstore,
    KnownBuckets.prv,
    KnownBuckets.tmp,
  ]);
  const targetBucket = backend.knownBucketFromCDN(resolvedCdn);

  return uploadsComplete(
    ctx,
    uploadConfig,
    formData,
    version.cdn_key,
    targetBucket,
    [KnownBuckets.hashstore, KnownBuckets.prv, KnownBuckets.tmp],
    async (successfullyCopied, slot) => {
      await safeWorkVersionJsonUpdate<FileMetadataSection>(workVersionId, (metadata) => {
        const readMetadata = coerceToObject(metadata);
        const updatedMetadata: FileMetadataSection = {
          ...makeDefaultWorkVersionMetadata(),
          ...readMetadata,
          files: { ...(readMetadata?.files || {}) },
        };

        return finalizeFileMetadata(updatedMetadata, successfullyCopied, slot);
      });
    },
    { workVersionId },
  );
}

export function siteUploadsComplete(
  ctx: SiteContext,
  formData: FormData,
): ReturnType<typeof uploadsComplete>;
export function siteUploadsComplete(
  ctx: SiteContext,
  uploadConfig: FileUploadConfig,
  formData: FormData,
): ReturnType<typeof uploadsComplete>;
export async function siteUploadsComplete(
  ctx: SiteContext,
  configOrFormData: FileUploadConfig | FormData,
  formData?: FormData,
) {
  const withoutConfig = configOrFormData instanceof FormData;
  const uploadConfig = withoutConfig ? undefined : configOrFormData;
  const resolvedFormData = (withoutConfig ? configOrFormData : formData) as FormData;
  return uploadsComplete(
    ctx,
    uploadConfig,
    resolvedFormData,
    // The folder the site website page uploads into (`FileDropzone folder`)
    `static/site/${ctx.site.name}`,
    KnownBuckets.pub,
    [KnownBuckets.hashstore, KnownBuckets.pub, KnownBuckets.tmp],
    async (successfullyCopied, slot) => {
      await safeSiteDataUpdate<FileMetadataSection>(ctx.site.id, (data) => {
        const readData = coerceToObject(data);
        const updatedData: FileMetadataSection = {
          ...readData,
          files: { ...(readData?.files || {}) },
        };

        return finalizeFileMetadata(updatedData, successfullyCopied, slot) as FileMetadataSection;
      });
    },
    { siteId: ctx.site.id, siteName: ctx.site.name },
  );
}
