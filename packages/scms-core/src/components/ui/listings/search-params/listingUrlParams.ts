/**
 * URL-state helpers and date presets shared by the URL-backed listing
 * controls (search, filter chips, date filter, pagination).
 *
 * The URL is the canonical source of truth for listing state. Every control
 * mutates the `URLSearchParams` through these helpers — never directly — so
 * `page` is always reset to 1 when any other param changes and multi-select
 * filters share one CSV encoding (`siteIds=a,b,c`).
 */

import { subDays, subMonths, subYears } from 'date-fns';
import { hyphenatedFromDate } from '../../../../utils/date.js';

/* -----------------------------------------------------------------------------
 * Search
 *
 * Three characters is the smallest input that gives a useful result with
 * pg_trgm: trigrams are 3-character n-grams, so the GIN trigram indexes from
 * `20260526223800_add_submission_search_trgm_indexes` can only accelerate
 * substring lookups of length >= 3. Anything shorter falls back to a seqscan
 * and is also so non-specific that it returns nearly every row, drowning the
 * UI. Both the search input and the loaders' `listingSearchQuerySchema` enforce this
 * floor — the URL never carries `?q=` for sub-threshold input.
 * -------------------------------------------------------------------------- */

export const LISTING_SEARCH_MIN_LENGTH = 3;
export const LISTING_SEARCH_MAX_LENGTH = 200;

/* -----------------------------------------------------------------------------
 * Paging
 * -------------------------------------------------------------------------- */

/** The page sizes a listing offers, and the one it uses when the URL has none. */
export type ListingPaging = { options: readonly number[]; defaultPerPage: number };

/* -----------------------------------------------------------------------------
 * Date range
 * -------------------------------------------------------------------------- */

export type ListingDatePresetId =
  'anytime' | 'today' | 'past_week' | 'past_month' | 'past_year' | 'custom';

export const LISTING_DATE_PRESETS: { id: ListingDatePresetId; label: string }[] = [
  { id: 'anytime', label: 'Anytime' },
  { id: 'today', label: 'Today' },
  { id: 'past_week', label: 'Past week' },
  { id: 'past_month', label: 'Past month' },
  { id: 'past_year', label: 'Past year' },
  { id: 'custom', label: 'Custom range' },
];

/** Presets that resolve to a concrete `from` / `to` window. */
export type ListingDateRangePresetId = Exclude<ListingDatePresetId, 'anytime' | 'custom'>;

export const LISTING_DATE_PRESET_LABEL: Record<ListingDatePresetId, string> = Object.fromEntries(
  LISTING_DATE_PRESETS.map((preset) => [preset.id, preset.label]),
) as Record<ListingDatePresetId, string>;

/**
 * Concrete from/to dates for a relative preset, computed against `now`.
 * URLs store the resolved dates (not the preset name) so shared links remain
 * stable: a "Past week" link sent today shows the same window when opened
 * tomorrow.
 *
 * The month and year arithmetic deliberately delegates to `date-fns` so the
 * day-of-month is clamped to the last valid day of the target month rather
 * than overflowing forward — `Date.setMonth(n)` on May 31 would otherwise
 * land on May 1 (since April 31 doesn't exist), and `Date.setFullYear(y - 1)`
 * on Feb 29 of a leap year would land on March 1 of the prior year.
 */
export function computeDatePresetRange(
  preset: ListingDateRangePresetId,
  now: Date = new Date(),
): { from: string; to: string } {
  const to = hyphenatedFromDate(now);
  let fromDate = new Date(now);
  switch (preset) {
    case 'today':
      break;
    case 'past_week':
      fromDate = subDays(fromDate, 7);
      break;
    case 'past_month':
      fromDate = subMonths(fromDate, 1);
      break;
    case 'past_year':
      fromDate = subYears(fromDate, 1);
      break;
  }
  return { from: hyphenatedFromDate(fromDate), to };
}

/**
 * Reverse-resolve `from` / `to` to a preset id. Used to label the date filter
 * chip when the URL was set via a preset earlier the same day, and to drive
 * the active-row highlight in the popover. Falls back to `custom` when the
 * pair doesn't match any preset for today.
 */
export function matchPresetForRange(
  from: string | undefined,
  to: string | undefined,
  now: Date = new Date(),
): ListingDatePresetId {
  if (!from && !to) return 'anytime';
  const today = hyphenatedFromDate(now);
  if (to !== today) return 'custom';
  if (from === today) return 'today';
  if (from === computeDatePresetRange('past_week', now).from) return 'past_week';
  if (from === computeDatePresetRange('past_month', now).from) return 'past_month';
  if (from === computeDatePresetRange('past_year', now).from) return 'past_year';
  return 'custom';
}

/* -----------------------------------------------------------------------------
 * URL search-params helpers
 *
 * Every mutation funnels through `setListingParam` so `page` is consistently reset
 * to 1. Components only ever build the next URLSearchParams via these.
 * -------------------------------------------------------------------------- */

export function setListingParam(
  searchParams: URLSearchParams,
  key: string,
  value: string | undefined,
): URLSearchParams {
  const next = new URLSearchParams(searchParams);
  if (value === undefined || value === '') {
    next.delete(key);
  } else {
    next.set(key, value);
  }
  next.delete('page');
  return next;
}

export type ListingDateParams = { from?: string; to?: string; noDate?: boolean };

/**
 * Writes a date filter in one go. A range and "no date" never mix: `noDate` clears `from` and
 * `to`, and a range clears the no-date param.
 */
export function setListingDateParams(
  searchParams: URLSearchParams,
  next: ListingDateParams,
  noDateParamKey?: string,
): URLSearchParams {
  const noDate = next.noDate === true;
  let updated = setListingParam(searchParams, 'from', noDate ? undefined : next.from);
  updated = setListingParam(updated, 'to', noDate ? undefined : next.to);
  if (noDateParamKey) {
    updated = setListingParam(updated, noDateParamKey, noDate ? '1' : undefined);
  }
  return updated;
}

/** A multi-select param's value (`a,b,c`) as a list; missing or empty is `[]`. */
export function parseListingCsv(value: string | null | undefined): string[] {
  return value ? value.split(',').filter(Boolean) : [];
}

/**
 * With `keepEmpty`, an empty selection is written as a present-but-empty param
 * (`?statuses=`) instead of removing it — needed when absence means "use the
 * default", so that "All" survives a reload.
 */
export function setListingCsvParam(
  searchParams: URLSearchParams,
  key: string,
  values: readonly string[],
  { keepEmpty = false }: { keepEmpty?: boolean } = {},
): URLSearchParams {
  if (keepEmpty && values.length === 0) {
    const next = new URLSearchParams(searchParams);
    next.set(key, '');
    next.delete('page');
    return next;
  }
  return setListingParam(searchParams, key, values.length ? values.join(',') : undefined);
}

/**
 * The params a listing's "Clear filters" wipes. A key in `defaults` has a
 * selection the listing applies when the URL lacks it, so clearing writes it
 * empty (`?statuses=`) to mean "All" instead of falling back to the default.
 */
export type ListingFilters = {
  keys: readonly string[];
  defaults?: Readonly<Record<string, readonly string[]>>;
};

export function clearListingFilters(
  searchParams: URLSearchParams,
  { keys, defaults = {} }: ListingFilters,
): URLSearchParams {
  const next = new URLSearchParams(searchParams);
  for (const key of keys) {
    next.delete(key);
  }
  for (const key of Object.keys(defaults)) {
    next.set(key, '');
  }
  next.delete('page');
  return next;
}

export function hasActiveListingFilters(
  searchParams: URLSearchParams,
  { keys }: ListingFilters,
): boolean {
  return keys.some((key) => Boolean(searchParams.get(key)));
}
