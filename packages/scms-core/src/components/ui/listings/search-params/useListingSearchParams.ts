import { useCallback, useMemo, useRef } from 'react';
import { useLocation, useNavigation, useSearchParams, type NavigateOptions } from 'react-router';

type NextParams = URLSearchParams | ((prev: URLSearchParams) => URLSearchParams);

/**
 * The search of the page the listing is loading, or null. Only a GET to the same page counts: a
 * form posting there resolves to a URL without the query, and isn't a change of filters.
 */
function usePendingListingSearch(): string | null {
  const navigation = useNavigation();
  const location = useLocation();
  const isGet = !navigation.formMethod || navigation.formMethod.toLowerCase() === 'get';
  return navigation.state === 'loading' &&
    isGet &&
    navigation.location?.pathname === location.pathname
    ? navigation.location.search
    : null;
}

/**
 * True while the listing's own page is loading new search params (a filter, sort, search or page
 * change), so a control can show that the list is on its way.
 */
export function useListingNavigationPending(): boolean {
  return usePendingListingSearch() !== null;
}

/**
 * Builds the next params on the latest ones, this call's included, and sends them: two changes made
 * before the page re-renders both land.
 */
export function applyListingParams(
  latest: { current: URLSearchParams },
  next: NextParams,
  send: (value: URLSearchParams) => void,
) {
  const value = typeof next === 'function' ? next(new URLSearchParams(latest.current)) : next;
  latest.current = value;
  send(value);
}

/**
 * Points `latest` at what the page shows only when that changes, so a re-render for any other
 * reason (typing, a popover) doesn't drop a change already sent but not yet shown.
 */
export function followShownParams(
  shown: { current: URLSearchParams },
  latest: { current: URLSearchParams },
  searchParams: URLSearchParams,
) {
  if (shown.current !== searchParams) {
    shown.current = searchParams;
    latest.current = searchParams;
  }
}

/**
 * `useSearchParams` for a URL-backed listing, read from where the page is going: while the loader
 * of a change is still running, the controls already show the new value, and a second change made
 * in the meantime builds on the first instead of on the old URL.
 */
export function useListingSearchParams() {
  const [current, setSearchParams] = useSearchParams();
  const pendingSearch = usePendingListingSearch();
  const searchParams = useMemo(
    () => (pendingSearch === null ? current : new URLSearchParams(pendingSearch)),
    [pendingSearch, current],
  );
  const shown = useRef(searchParams);
  const latest = useRef(searchParams);
  followShownParams(shown, latest, searchParams);
  const set = useCallback(
    (next: NextParams, options?: NavigateOptions) =>
      applyListingParams(latest, next, (value) => setSearchParams(value, options)),
    [setSearchParams],
  );

  return [searchParams, set] as const;
}
