import { Suspense, useEffect, useEffectEvent, useMemo, useState } from 'react';
import type { AuthorFieldMetadata } from '@curvenote/scms-core';
import {
  MetadataExtractSection,
  ChooseThumbnailSection,
  CaptureMetadataSection,
  collectAllFigures,
  shouldShowFiguresRetry,
  buildThumbnailCandidateLocators,
  encodeFigureLocator,
  resolveThumbnailSelection,
} from '@curvenote/scms-core';
import type { WorkUploadDetails } from './loadWorkUploadDetails.server';
import { useDocumentPreviews } from './useDocumentPreviews';

export type WorkDetailsValues = {
  authorMetadata: AuthorFieldMetadata;
  thumbnail: string | null;
};

type WorkDetailsSectionsProps = {
  details: WorkUploadDetails;
  onChange: (values: WorkDetailsValues) => void;
};

export function WorkDetailsSections({ details, onChange }: WorkDetailsSectionsProps) {
  const { title, extractedMetadata, authorFieldMetadata, inheritedThumbnail } = details;
  const { hasMetadataExtractScope } = details;
  const previews = useDocumentPreviews(details);
  const { previewList, isGeneratingFigures } = previews;
  const [selectedThumbnail, setSelectedThumbnail] = useState<string | null>(() =>
    inheritedThumbnail?.key ? encodeFigureLocator(inheritedThumbnail.key) : null,
  );
  const [authorMetadata, setAuthorMetadata] = useState<AuthorFieldMetadata>(authorFieldMetadata);

  const thumbnailLocators = useMemo(
    () =>
      buildThumbnailCandidateLocators(
        collectAllFigures(previewList).map(({ figure }) => encodeFigureLocator(figure.key)),
        inheritedThumbnail?.key,
      ),
    [previewList, inheritedThumbnail?.key],
  );
  const effectiveSelectedThumbnail = useMemo(
    () => resolveThumbnailSelection(thumbnailLocators, selectedThumbnail),
    [thumbnailLocators, selectedThumbnail],
  );

  useEffect(() => {
    setAuthorMetadata(authorFieldMetadata);
  }, [authorFieldMetadata]);

  const reportChange = useEffectEvent(onChange);

  useEffect(() => {
    reportChange({ authorMetadata, thumbnail: effectiveSelectedThumbnail });
  }, [authorMetadata, effectiveSelectedThumbnail]);

  return (
    <>
      {hasMetadataExtractScope ? (
        <Suspense
          fallback={<p className="text-sm text-muted-foreground">Loading document previews…</p>}
        >
          <MetadataExtractSection
            previewList={previewList}
            isPreviewsLoading={previews.isPreviewsLoading}
            previewOverlayMessage={previews.previewOverlayMessage}
            previewError={previews.previewError}
            extractedMetadata={extractedMetadata}
            title={title}
            authorMetadata={authorMetadata}
            onAuthorMetadataChange={setAuthorMetadata}
            previewCandidateFileCount={previews.previewFilePaths.length}
            onRetryPreview={previews.handleRetryPreview}
          />
        </Suspense>
      ) : (
        <CaptureMetadataSection
          title={title}
          authorMetadata={authorMetadata}
          onAuthorMetadataChange={setAuthorMetadata}
        />
      )}
      {hasMetadataExtractScope ? (
        <ChooseThumbnailSection
          previewList={previewList}
          value={effectiveSelectedThumbnail}
          onChange={setSelectedThumbnail}
          pinnedThumbnail={inheritedThumbnail ?? null}
          isFiguresLoading={isGeneratingFigures}
          showFiguresRetry={shouldShowFiguresRetry({
            figuresFetchFinished: previews.figuresFetchFinished,
            isGeneratingFigures,
            figuresExtractionSucceededWithNoFigures:
              previews.figuresExtractionSucceededWithNoFigures,
          })}
          onRetryFigures={previews.handleRetryFigures}
          onSkipFigures={previews.handleSkipFigures}
        />
      ) : null}
    </>
  );
}
