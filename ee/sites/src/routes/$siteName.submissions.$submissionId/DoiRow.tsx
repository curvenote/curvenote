import type { ReactNode } from 'react';
import { DoiLink } from './DoiLink.js';
import { DoiRegistrationState } from './DoiRegistrationState.js';
import { doiRowRefreshKey, useDoiRowRefresh } from './doiRowRefresh.js';
import { RegisterDoi } from './RegisterDoi.js';
import { useRegisterDoiFetcher } from './RegisterDoiFetcher.js';
import type { DoiRowState } from './types.js';

type DoiRowProps = {
  state: DoiRowState;
  /** site.doi.register + the DOI feature flag. */
  canRegister: boolean;
  resolvesTo: string;
  siteTitle: string;
  setupUrl?: string;
  /** Polled while the row can still change on its own; reloads the page whenever it would change. */
  statusUrl: string;
  empty: ReactNode;
};

/** The DOI row. Retry submits through the page's register-doi fetcher. */
export function DoiRow({
  state,
  canRegister,
  resolvesTo,
  siteTitle,
  setupUrl,
  statusUrl,
  empty,
}: DoiRowProps) {
  useDoiRowRefresh(
    statusUrl,
    doiRowRefreshKey(state.kind === 'registration' ? state.registration : null),
  );
  const fetcher = useRegisterDoiFetcher();

  switch (state.kind) {
    case 'registration':
      return (
        <DoiRegistrationState
          registration={state.registration}
          canRegister={canRegister}
          fetcher={fetcher}
          retry={{ readiness: state.retryReadiness, resolvesTo, siteTitle, setupUrl }}
        />
      );
    case 'doi':
      return <DoiLink doi={state.doi} />;
    case 'register':
      return (
        <RegisterDoi
          readiness={state.readiness}
          resolvesTo={resolvesTo}
          siteTitle={siteTitle}
          setupUrl={setupUrl}
          canRegister={canRegister}
        />
      );
    case 'none':
      return <>{empty}</>;
  }
}
