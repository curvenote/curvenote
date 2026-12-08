import { useEffect, useRef } from 'react';
import type { useFetcher } from 'react-router';
import { ui } from '@curvenote/scms-core';
import { isActionError } from './describeOutcome';

type FetcherResult = { state: ReturnType<typeof useFetcher>['state']; data: unknown };

function successMessage(data: unknown): string | null {
  if (typeof data !== 'object' || data === null || !('message' in data)) {
    return null;
  }
  if (typeof data.message !== 'string') {
    return null;
  }
  return data.message;
}

export function useResultToasts(fetcher: FetcherResult, onSuccess?: () => void) {
  const prevState = useRef(fetcher.state);
  useEffect(() => {
    const wasBusy = prevState.current !== 'idle';
    prevState.current = fetcher.state;
    const result = fetcher.data;
    if (!wasBusy || fetcher.state !== 'idle' || !result) {
      return;
    }
    if (isActionError(result)) {
      ui.toastError(result.error.message);
      return;
    }
    const message = successMessage(result);
    if (message) {
      ui.toastSuccess(message);
    }
    onSuccess?.();
  }, [fetcher.state, fetcher.data, onSuccess]);
}
