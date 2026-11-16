import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFetcher, useRevalidator } from 'react-router';
import type { DocumentPreviewItem } from '@curvenote/scms-core';
import {
  ui,
  PREVIEW_BUSY_MESSAGES,
  useRotatingMessage,
  applyFiguresFetcherStateTransition,
  nextAutoFiguresAttempts,
  pendingFigurePathsKey,
  shouldAutoSubmitFiguresFetch,
  shouldClearFiguresFetchFinishedForPendingKey,
  shouldManualRetryFigures,
  shouldResetFiguresAutoAttemptsForPendingKey,
  isPreviewCandidate,
  resolvePreviewImagePresence,
} from '@curvenote/scms-core';
import type { WorkUploadDetails } from './loadWorkUploadDetails.server';

type DocumentPreviews = {
  previewList: DocumentPreviewItem[];
  previewFilePaths: string[];
  isPreviewsLoading: boolean;
  previewOverlayMessage: string;
  previewError: string | null;
  isGeneratingFigures: boolean;
  figuresFetchFinished: boolean;
  figuresExtractionSucceededWithNoFigures: boolean;
  handleRetryPreview: () => void;
  handleRetryFigures: () => void;
  handleSkipFigures: () => void;
};

export function useDocumentPreviews(details: WorkUploadDetails): DocumentPreviews {
  const { metadata, previews = [], hasMetadataExtractScope } = details;
  const rawPreviews: DocumentPreviewItem[] = Array.isArray(previews) ? previews : [];
  const revalidator = useRevalidator();
  const fetchPreviewsFetcher = useFetcher();
  const fetchPreviewFiguresFetcher = useFetcher();
  const hasTriggeredFetchPreviews = useRef(false);
  const figuresAutoAttempts = useRef(0);
  const lastPendingFigurePathsKeyRef = useRef('');
  const [hasSkippedFigures, setHasSkippedFigures] = useState(false);
  const [figuresFetchFinished, setFiguresFetchFinished] = useState(false);
  const figuresFetchWasInFlight = useRef(false);
  const seenPreviewPathsRef = useRef<Set<string> | null>(null);

  const files = (metadata?.files ?? {}) as Record<
    string,
    { path?: string; name?: string; type?: string }
  >;
  const previewFilePaths = Object.entries(files)
    .filter(([, f]) => isPreviewCandidate(f))
    .map(([path]) => path);
  const previewFilePathSet = new Set(previewFilePaths);
  const previewList = rawPreviews.filter((p) => previewFilePathSet.has(p.path));
  const previewPaths = new Set(previewList.map((p) => p.path));
  const missingPreviewPaths = previewFilePaths.filter((p) => !previewPaths.has(p));
  const shouldFetchPreviews =
    hasMetadataExtractScope && previewFilePaths.length > 0 && missingPreviewPaths.length > 0;
  const shouldFetchPreviewFigures =
    hasMetadataExtractScope &&
    previewList.some((p) => p.figuresPending === true) &&
    !hasSkippedFigures;
  const pendingFigurePathsSignature = useMemo(
    () => pendingFigurePathsKey(previewList),
    [previewList],
  );

  useEffect(() => {
    if (!hasMetadataExtractScope) {
      return;
    }

    const currentUploadPaths = new Set(previewFilePaths);
    const seen = seenPreviewPathsRef.current;
    if (seen === null) {
      seenPreviewPathsRef.current = new Set(rawPreviews.map((p) => p.path));
      return;
    }

    for (const preview of rawPreviews) {
      if (seen.has(preview.path)) {
        continue;
      }
      seen.add(preview.path);

      if (currentUploadPaths.has(preview.path)) {
        continue;
      }

      const fileName = preview.data?.name?.trim() || preview.path;
      ui.toastInfo(
        `The preview of ${fileName} completed in the background and was cached for next time you upload this file.`,
      );
    }
  }, [hasMetadataExtractScope, rawPreviews, previewFilePaths]);

  useEffect(() => {
    if (!shouldFetchPreviews) {
      return;
    }
    setHasSkippedFigures(false);
    figuresAutoAttempts.current = 0;
    setFiguresFetchFinished(false);
  }, [shouldFetchPreviews]);

  useEffect(() => {
    if (
      !shouldResetFiguresAutoAttemptsForPendingKey({
        previousKey: lastPendingFigurePathsKeyRef.current,
        nextKey: pendingFigurePathsSignature,
      })
    ) {
      return;
    }
    lastPendingFigurePathsKeyRef.current = pendingFigurePathsSignature;
    figuresAutoAttempts.current = 0;
    if (shouldClearFiguresFetchFinishedForPendingKey({ nextKey: pendingFigurePathsSignature })) {
      setFiguresFetchFinished(false);
    }
  }, [pendingFigurePathsSignature]);

  useEffect(() => {
    if (!shouldFetchPreviews) {
      hasTriggeredFetchPreviews.current = false;
      return;
    }
    if (hasTriggeredFetchPreviews.current || fetchPreviewsFetcher.state !== 'idle') {
      return;
    }
    hasTriggeredFetchPreviews.current = true;
    fetchPreviewsFetcher.submit(
      { intent: 'fetch-previews', uploadFlowTrigger: 'auto' },
      { method: 'POST' },
    );
  }, [shouldFetchPreviews, fetchPreviewsFetcher.state, fetchPreviewsFetcher]);

  useEffect(() => {
    if (!shouldFetchPreviewFigures) {
      figuresAutoAttempts.current = 0;
      return;
    }
    if (
      !shouldAutoSubmitFiguresFetch({
        shouldFetchPreviewFigures,
        fetcherState: fetchPreviewFiguresFetcher.state,
        autoAttempts: figuresAutoAttempts.current,
      })
    ) {
      return;
    }
    figuresAutoAttempts.current = nextAutoFiguresAttempts(figuresAutoAttempts.current);
    fetchPreviewFiguresFetcher.submit({ intent: 'fetch-preview-figures' }, { method: 'POST' });
  }, [shouldFetchPreviewFigures, fetchPreviewFiguresFetcher.state, fetchPreviewFiguresFetcher]);

  useEffect(() => {
    const transition = applyFiguresFetcherStateTransition({
      fetcherState: fetchPreviewFiguresFetcher.state,
      wasInFlight: figuresFetchWasInFlight.current,
    });
    figuresFetchWasInFlight.current = transition.wasInFlight;
    if (transition.fetchFinished) {
      setFiguresFetchFinished(true);
    }
  }, [fetchPreviewFiguresFetcher.state]);

  useEffect(() => {
    if (fetchPreviewsFetcher.state === 'idle' && fetchPreviewsFetcher.data?.error) {
      ui.toastError(fetchPreviewsFetcher.data.error.message);
    }
  }, [fetchPreviewsFetcher.state, fetchPreviewsFetcher.data]);

  useEffect(() => {
    if (fetchPreviewFiguresFetcher.state === 'idle' && fetchPreviewFiguresFetcher.data?.error) {
      ui.toastError(fetchPreviewFiguresFetcher.data.error.message);
    }
  }, [fetchPreviewFiguresFetcher.state, fetchPreviewFiguresFetcher.data]);

  const handleRetryPreview = useCallback(() => {
    if (fetchPreviewsFetcher.state !== 'idle') {
      return;
    }
    hasTriggeredFetchPreviews.current = true;
    figuresAutoAttempts.current = 0;
    setFiguresFetchFinished(false);
    setHasSkippedFigures(false);
    fetchPreviewsFetcher.submit(
      { intent: 'fetch-previews', uploadFlowTrigger: 'manual_preview_retry' },
      { method: 'POST' },
    );
  }, [fetchPreviewsFetcher]);

  const handleRetryFigures = useCallback(() => {
    if (!shouldManualRetryFigures(fetchPreviewFiguresFetcher.state)) {
      return;
    }
    setHasSkippedFigures(false);
    setFiguresFetchFinished(false);
    fetchPreviewFiguresFetcher.submit(
      { intent: 'fetch-preview-figures', force: 'true' },
      { method: 'POST' },
    );
  }, [fetchPreviewFiguresFetcher]);

  const handleSkipFigures = useCallback(() => {
    setHasSkippedFigures(true);
  }, []);

  const isGeneratingPreviews =
    fetchPreviewsFetcher.state === 'loading' || fetchPreviewsFetcher.state === 'submitting';
  const isGeneratingFigures =
    !hasSkippedFigures &&
    (fetchPreviewFiguresFetcher.state === 'loading' ||
      fetchPreviewFiguresFetcher.state === 'submitting');
  const isPreviewsLoading =
    isGeneratingPreviews ||
    (revalidator.state === 'loading' && !isGeneratingFigures && !shouldFetchPreviewFigures);
  const rotatingPreviewMessage = useRotatingMessage(PREVIEW_BUSY_MESSAGES, isGeneratingPreviews);
  const previewOverlayMessage = isGeneratingPreviews
    ? rotatingPreviewMessage
    : 'Refreshing previews…';
  const previewError = fetchPreviewsFetcher.data?.error?.message ?? null;
  const figuresExtractionSucceededWithNoFigures =
    previewFilePaths.length > 0 &&
    resolvePreviewImagePresence(previewFilePaths, previewList) === 'absent';

  return {
    previewList,
    previewFilePaths,
    isPreviewsLoading,
    previewOverlayMessage,
    previewError,
    isGeneratingFigures,
    figuresFetchFinished,
    figuresExtractionSucceededWithNoFigures,
    handleRetryPreview,
    handleRetryFigures,
    handleSkipFigures,
  };
}
