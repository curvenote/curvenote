import type { Prisma } from '@curvenote/scms-db';
import type { FileMetadataSectionItem } from '@curvenote/scms-core';
import {
  scopes,
  computeManuscriptSourceSignature,
  UPLOAD_ANALYSIS_METADATA_KEY,
  uploadFactPresenceFromValue,
  clearUploadAnalysisMetadataFacts,
  mystFrontmatterToAuthorField,
  isPreviewCandidate,
} from '@curvenote/scms-core';
import type { SecureContext } from '@curvenote/scms-server';
import {
  findWorkByVersion,
  getPrismaClient,
  safeWorkVersionJsonUpdate,
  signFilesInMetadata,
  updateWorkVersionTitle,
  updateWorkVersionAuthorMetadata,
  userHasScope,
} from '@curvenote/scms-server';
import { data } from 'react-router';
import {
  handleFetchPreviewsIntent,
  handleFetchPreviewFiguresIntent,
  readDocumentPreviewsFromObjectTable,
  extractMetadataFromPreviews,
  summarizePreviewCandidateFiles,
  sanitizeUploadFlowFailureReason,
  normalizeUploadFlowTrigger,
  resolveMetadataExtractionTrigger,
  trackDocumentPreviewStarted,
  trackDocumentPreviewAnalytics,
  trackMetadataExtractionStarted,
  trackMetadataExtractionAnalytics,
} from './docPreview.server';
import { extractionSourcePath } from './extractionSource.server';
import type { WorkUploadTarget } from './validateUpload.server';

const METADATA_EXTRACT_SOURCE_KEY = 'frontmatter.myst.source';

type PreviewsInput = {
  intent:
    'fetch-previews' | 'fetch-preview-figures' | 'extract-metadata' | 'clear-extracted-metadata';
  path?: string;
  force?: 'true' | 'false';
  uploadFlowTrigger?: Parameters<typeof normalizeUploadFlowTrigger>[0];
};

export async function handleWorkVersionPreviews(
  ctx: SecureContext,
  target: WorkUploadTarget,
  { intent, path: targetPath, force, uploadFlowTrigger }: PreviewsInput,
) {
  const { workId, workVersionId } = target;

  if (intent === 'fetch-previews') {
    if (
      !userHasScope(ctx.user, scopes.app.works.metadataExtract, undefined, {
        ignoreSystemAdmin: true,
      })
    ) {
      return data(
        {
          error: {
            type: 'general',
            message: 'You do not have permission to generate document previews',
          },
        },
        { status: 403 },
      );
    }
    try {
      const work = await findWorkByVersion(workVersionId);
      const files = (work?.metadata as Record<string, unknown> | undefined)?.files as
        Record<string, FileMetadataSectionItem> | undefined;
      const candidateSummary = summarizePreviewCandidateFiles(files, isPreviewCandidate);
      const previewTrigger = normalizeUploadFlowTrigger(uploadFlowTrigger);
      await trackDocumentPreviewStarted(ctx, {
        workId,
        workVersionId,
        uploadFlowTrigger: previewTrigger,
        ...candidateSummary,
      });
      const { previews } = await handleFetchPreviewsIntent(workVersionId, ctx);
      console.info('[work-upload] document previews generated', {
        workVersionId,
        previewCount: previews.length,
      });
      await trackDocumentPreviewAnalytics(ctx, {
        workId,
        workVersionId,
        uploadFlowTrigger: previewTrigger,
        ...candidateSummary,
        previews,
      });
      return data({ ok: true, previewsGenerated: previews.length });
    } catch (err) {
      console.error('[work-upload] document preview generation failed', {
        workVersionId,
        err,
      });
      const work = await findWorkByVersion(workVersionId);
      const files = (work?.metadata as Record<string, unknown> | undefined)?.files as
        Record<string, FileMetadataSectionItem> | undefined;
      const candidateSummary = summarizePreviewCandidateFiles(files, isPreviewCandidate);
      const previewTrigger = normalizeUploadFlowTrigger(uploadFlowTrigger);
      await trackDocumentPreviewAnalytics(ctx, {
        workId,
        workVersionId,
        uploadFlowTrigger: previewTrigger,
        ...candidateSummary,
        previews: [],
        failureReason: sanitizeUploadFlowFailureReason(
          err instanceof Error ? err.message : 'preview_generation_failed',
        ),
      });
      const message = err instanceof Error ? err.message : 'Failed to generate document previews';
      return data({ error: { type: 'general', message } }, { status: 500 });
    }
  }

  if (intent === 'fetch-preview-figures') {
    if (
      !userHasScope(ctx.user, scopes.app.works.metadataExtract, undefined, {
        ignoreSystemAdmin: true,
      })
    ) {
      return data(
        {
          error: {
            type: 'general',
            message: 'You do not have permission to generate document preview figures',
          },
        },
        { status: 403 },
      );
    }
    try {
      const { previews } = await handleFetchPreviewFiguresIntent(workVersionId, ctx, {
        forceRetry: force === 'true',
      });
      return data({ ok: true, previewFiguresGenerated: previews.length });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate document preview figures';
      return data({ error: { type: 'general', message } }, { status: 500 });
    }
  }

  if (intent === 'clear-extracted-metadata') {
    if (
      !userHasScope(ctx.user, scopes.app.works.metadataExtract, undefined, {
        ignoreSystemAdmin: true,
      })
    ) {
      return data(
        {
          error: {
            type: 'general',
            message: 'You do not have permission to clear extracted metadata',
          },
        },
        { status: 403 },
      );
    }
    await safeWorkVersionJsonUpdate(workVersionId, (current?: Prisma.JsonValue) => {
      const meta = (current as Record<string, unknown>) || {};
      const next = { ...meta };
      delete next['frontmatter.myst'];
      delete next[METADATA_EXTRACT_SOURCE_KEY];
      return clearUploadAnalysisMetadataFacts(next) as Prisma.JsonObject;
    });
    const prisma = await getPrismaClient();
    await prisma.workVersion.update({
      where: { id: workVersionId },
      data: {
        title: '',
        authors: [],
        author_details: [],
        date_modified: new Date().toISOString(),
      },
      select: { id: true },
    });
    return data({ ok: true });
  }

  if (intent === 'extract-metadata') {
    if (
      !userHasScope(ctx.user, scopes.app.works.metadataExtract, undefined, {
        ignoreSystemAdmin: true,
      })
    ) {
      return data(
        {
          error: {
            type: 'general',
            message: 'You do not have permission to extract metadata from previews',
          },
        },
        { status: 403 },
      );
    }
    const work = await findWorkByVersion(workVersionId);
    if (!work) {
      return data(
        { error: { type: 'general', message: 'Work version not found' } },
        { status: 404 },
      );
    }
    const currentMeta = (work.metadata as Record<string, unknown>) ?? {};
    const hasMystFrontmatter = currentMeta['frontmatter.myst'] != null;
    const currentSourceSignature = computeManuscriptSourceSignature(currentMeta);
    const cachedSourceSignature = currentMeta[METADATA_EXTRACT_SOURCE_KEY];
    const forceReextract = force === 'true';
    const extractionTrigger = resolveMetadataExtractionTrigger(uploadFlowTrigger, forceReextract);
    const hasCachedSourceSignature =
      typeof cachedSourceSignature === 'string' && cachedSourceSignature !== '';
    const isLegacyCache = !hasCachedSourceSignature;
    if (
      !forceReextract &&
      hasMystFrontmatter &&
      (isLegacyCache || cachedSourceSignature === currentSourceSignature)
    ) {
      return data({ ok: true });
    }
    const signedMetadata = await signFilesInMetadata(
      (work.metadata as Parameters<typeof signFilesInMetadata>[0]) ?? {},
      work.cdn ?? '',
      ctx,
    );
    const previews = await readDocumentPreviewsFromObjectTable(workVersionId, signedMetadata);
    const sourcePath = extractionSourcePath(currentMeta, targetPath);
    const selectedPreview =
      (sourcePath && previews.find((preview) => preview.path === sourcePath)) || previews[0];
    await trackMetadataExtractionStarted(ctx, {
      workId,
      workVersionId,
      uploadFlowTrigger: extractionTrigger,
      forceReextract,
      previewCount: previews.length,
      selectedPreview,
    });
    if (previews.length === 0) {
      console.warn('[work-upload] metadata extraction skipped: no document previews', {
        workVersionId,
      });
      await trackMetadataExtractionAnalytics(ctx, {
        workId,
        workVersionId,
        success: false,
        uploadFlowTrigger: extractionTrigger,
        forceReextract,
        previewCount: 0,
        failureReason: 'no_previews',
      });
      return data({ ok: true });
    }
    try {
      const extracted = await extractMetadataFromPreviews({ previews }, ctx, sourcePath);
      if (extracted != null) {
        await safeWorkVersionJsonUpdate(workVersionId, (current?: Prisma.JsonValue) => {
          const m = (current as Record<string, unknown>) || {};
          const existingAnalysis = m[UPLOAD_ANALYSIS_METADATA_KEY];
          const baseAnalysis =
            existingAnalysis &&
            typeof existingAnalysis === 'object' &&
            !Array.isArray(existingAnalysis) &&
            (existingAnalysis as { sourceSignature?: unknown }).sourceSignature ===
              currentSourceSignature
              ? (existingAnalysis as Record<string, unknown>)
              : {};
          return {
            ...m,
            'frontmatter.myst': extracted,
            [METADATA_EXTRACT_SOURCE_KEY]: currentSourceSignature,
            [UPLOAD_ANALYSIS_METADATA_KEY]: {
              ...baseAnalysis,
              source: 'metadata-preview',
              sourceSignature: currentSourceSignature,
              metadata: {
                ...((baseAnalysis.metadata as Record<string, unknown> | undefined) ?? {}),
                title: uploadFactPresenceFromValue(extracted.title),
                authors: uploadFactPresenceFromValue(extracted.authors),
                affiliations: uploadFactPresenceFromValue(extracted.affiliations),
              },
            },
          } as Prisma.JsonObject;
        });

        const mayOverwriteTitle = forceReextract || !work.title?.trim();
        const mayOverwriteAuthors = forceReextract || !work.authors?.length;
        const extractedTitle = extracted.title?.trim() ?? '';
        if (extractedTitle && mayOverwriteTitle) {
          await updateWorkVersionTitle(workVersionId, extractedTitle);
        }
        const extractedAuthorMetadata = mystFrontmatterToAuthorField(extracted);
        if (extractedAuthorMetadata.authors.length > 0 && mayOverwriteAuthors) {
          await updateWorkVersionAuthorMetadata(workVersionId, extractedAuthorMetadata);
        }
        await trackMetadataExtractionAnalytics(ctx, {
          workId,
          workVersionId,
          success: true,
          uploadFlowTrigger: extractionTrigger,
          forceReextract,
          previewCount: previews.length,
          selectedPreview,
          extracted,
        });
      } else {
        console.warn('[work-upload] metadata extraction returned no result', {
          workVersionId,
          path: selectedPreview?.path,
        });
        await trackMetadataExtractionAnalytics(ctx, {
          workId,
          workVersionId,
          success: false,
          uploadFlowTrigger: extractionTrigger,
          forceReextract,
          previewCount: previews.length,
          selectedPreview,
          failureReason: 'empty_result',
        });
      }
      return data({ ok: true });
    } catch (err) {
      console.error('[work-upload] metadata extraction failed', { workVersionId, err });
      await trackMetadataExtractionAnalytics(ctx, {
        workId,
        workVersionId,
        success: false,
        uploadFlowTrigger: extractionTrigger,
        forceReextract,
        previewCount: previews.length,
        selectedPreview,
        failureReason: sanitizeUploadFlowFailureReason(
          err instanceof Error ? err.message : 'metadata_extraction_failed',
        ),
      });
      const message =
        err instanceof Error ? err.message : 'Failed to extract metadata from document';
      return data({ error: { type: 'general', message } }, { status: 500 });
    }
  }

  return data({ error: { type: 'general', message: `Invalid intent ${intent}` } }, { status: 400 });
}
