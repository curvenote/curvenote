import { useCallback } from 'react';
import type { FetcherWithComponents } from 'react-router';
import type { DoiActionData } from './doi.utils.js';

/**
 * The action's error about the prefix the form posted, and a ref for the prefix input: each new
 * rejection moves focus back to that input, so the user lands on the field to fix.
 */
export function usePrefixFieldError(
  fetcher: Pick<FetcherWithComponents<DoiActionData>, 'state' | 'data'>,
) {
  const rejection =
    fetcher.state === 'idle' && fetcher.data?.field === 'prefix' ? fetcher.data : undefined;
  const inputRef = useCallback(
    (input: HTMLInputElement | null) => {
      if (rejection?.error) {
        input?.focus();
      }
    },
    [rejection],
  );
  return { error: rejection?.error, inputRef };
}
