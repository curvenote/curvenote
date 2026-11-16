import type {
  SecureContext,
  WorkVersionMetadata,
  ChecksMetadataSection,
  findWorkByVersion,
} from '@curvenote/scms-server';
import {
  userHasScope,
  signFilesInMetadata,
  ChecksMetadataSchema,
  makeDefaultWorkVersionMetadata,
  File as StorageFile,
  StorageBackend,
  KnownBuckets,
  resolveBucketForCdn,
} from '@curvenote/scms-server';
import type {
  FileMetadataSection,
  AuthorFieldMetadata,
  DocumentPreviewItem,
  ExtractedMetadata,
} from '@curvenote/scms-core';
import {
  FileMetadataSectionSchema,
  mystFrontmatterToAuthorField,
  scopes,
} from '@curvenote/scms-core';
import { signPreviewFigures, readDocumentPreviewsFromObjectTable } from './docPreview.server';

type UploadWork = NonNullable<Awaited<ReturnType<typeof findWorkByVersion>>>;

export type WorkUploadDetails = {
  cdnKey: string;
  metadata: WorkVersionMetadata & FileMetadataSection & ChecksMetadataSection;
  title: string;
  previews: DocumentPreviewItem[];
  extractedMetadata: ExtractedMetadata | null;
  authorFieldMetadata: AuthorFieldMetadata;
  inheritedThumbnail?: { key: string; signedUrl: string };
  hasMetadataExtractScope: boolean;
};

function readExtractedMetadata(rawMetadata: Record<string, unknown>): ExtractedMetadata | null {
  const mystFrontmatter = rawMetadata?.['frontmatter.myst'];
  if (
    mystFrontmatter != null &&
    typeof mystFrontmatter === 'object' &&
    !Array.isArray(mystFrontmatter)
  ) {
    return mystFrontmatter as ExtractedMetadata;
  }
  return null;
}

async function signInheritedThumbnail(
  ctx: SecureContext,
  work: UploadWork,
): Promise<WorkUploadDetails['inheritedThumbnail']> {
  const inheritedThumbnailKey =
    typeof work.thumbnail === 'string' && work.thumbnail.trim() ? work.thumbnail.trim() : null;
  if (!inheritedThumbnailKey || !work.cdn) {
    return undefined;
  }
  try {
    const backend = new StorageBackend(ctx, [KnownBuckets.prv, KnownBuckets.pub]);
    const bucket = resolveBucketForCdn(ctx, backend, work.cdn);
    const signedUrl = await new StorageFile(backend, inheritedThumbnailKey, bucket).url();
    return { key: inheritedThumbnailKey, signedUrl };
  } catch (err) {
    console.warn('[work-upload] failed to sign inherited thumbnail', inheritedThumbnailKey, err);
    return undefined;
  }
}

export async function loadWorkUploadDetails(
  ctx: SecureContext,
  work: UploadWork,
): Promise<WorkUploadDetails> {
  const rawMetadata = work.metadata || {};

  const fileMetadataResult = FileMetadataSectionSchema.safeParse(rawMetadata);
  const fileMetadata: FileMetadataSection = fileMetadataResult.success
    ? fileMetadataResult.data
    : { files: {} };

  const checksResult = ChecksMetadataSchema.safeParse(rawMetadata);
  const checks =
    checksResult.success && checksResult.data.checks ? checksResult.data.checks : { enabled: [] };

  const metadata: WorkVersionMetadata & FileMetadataSection & ChecksMetadataSection = {
    ...makeDefaultWorkVersionMetadata(),
    ...(rawMetadata as Record<string, any>),
    ...fileMetadata,
    ...checks,
  };

  const signedMetadata = await signFilesInMetadata(metadata, work.cdn ?? '', ctx);

  const cachedPreviews = await readDocumentPreviewsFromObjectTable(work.version_id, signedMetadata);
  const previews = await signPreviewFigures(cachedPreviews, work.cdn ?? '', ctx);
  const extractedMetadata = readExtractedMetadata(rawMetadata as Record<string, unknown>);
  const authorFieldMetadata = mystFrontmatterToAuthorField(extractedMetadata, work.authors ?? []);

  const inheritedThumbnail = await signInheritedThumbnail(ctx, work);

  const hasMetadataExtractScope = userHasScope(
    ctx.user,
    scopes.app.works.metadataExtract,
    undefined,
    { ignoreSystemAdmin: true },
  );

  return {
    cdnKey: work.cdn_key!,
    metadata: signedMetadata,
    title: work.title,
    previews: previews as DocumentPreviewItem[],
    extractedMetadata,
    authorFieldMetadata,
    inheritedThumbnail,
    hasMetadataExtractScope,
  };
}
