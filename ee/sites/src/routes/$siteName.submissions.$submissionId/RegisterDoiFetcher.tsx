import { useEffect } from 'react';
import { useFetcher } from 'react-router';
import type { FetcherWithComponents } from 'react-router';
import { ui } from '@curvenote/scms-core';
import type { RegisterDoiActionData } from './doi.server.js';

export type RegisterDoiFetcher = FetcherWithComponents<RegisterDoiActionData>;

/** Register and Retry share one fetcher by key, wherever on the page they are submitted from. */
export function useRegisterDoiFetcher(): RegisterDoiFetcher {
  return useFetcher<RegisterDoiActionData>({ key: 'register-doi' });
}

/**
 * Renders nothing. Toasts the Register DOI answer from the page, so the toast survives the dialog
 * unmounting when the row switches to the registration. Like TagChangeErrorToast, it keys on the
 * `data` object: a refused Register still revalidates the page.
 */
export function RegisterDoiToast() {
  const { data } = useRegisterDoiFetcher();
  useEffect(() => {
    if (data?.error) {
      ui.toastError(data.error);
    } else if (data?.info) {
      ui.toastSuccess(data.info);
    }
  }, [data]);
  return null;
}
