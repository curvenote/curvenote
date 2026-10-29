import { z } from 'zod';
import {
  LISTING_SEARCH_MAX_LENGTH,
  LISTING_SEARCH_MIN_LENGTH,
  parseListingCsv,
  type ListingPaging,
} from './listingUrlParams.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isCalendarDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** `?q=`: trimmed; dropped under `LISTING_SEARCH_MIN_LENGTH` or over `LISTING_SEARCH_MAX_LENGTH`. */
export const listingSearchQuerySchema = z.preprocess((value) => {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length >= LISTING_SEARCH_MIN_LENGTH ? trimmed : undefined;
}, z.string().max(LISTING_SEARCH_MAX_LENGTH).optional().catch(undefined));

/** A multi-select param (`?siteIds=a,b`) as a list; missing or empty is `[]`. */
export const listingCsvSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value : undefined),
  z.string().optional().transform(parseListingCsv),
);

/**
 * A multi-select param with a default: absent is `defaultIds`, present-but-empty
 * (`?statuses=`) is "All" (`[]`).
 */
export function listingCsvWithDefaultSchema(defaultIds: readonly string[]) {
  return z.preprocess(
    (value) => (typeof value === 'string' ? value : undefined),
    z
      .string()
      .optional()
      .transform((value) => (value === undefined ? [...defaultIds] : parseListingCsv(value))),
  );
}

/** `?from=` / `?to=`: a `YYYY-MM-DD` day that exists, else dropped. */
export const listingIsoDateSchema = z.preprocess(
  (value) =>
    typeof value === 'string' && ISO_DATE.test(value) && isCalendarDate(value) ? value : undefined,
  z.string().optional(),
);

/** `ListingDateFilter`'s no-date mode (`?<noDateOption.paramKey>=1`); any other value is off. */
export const listingNoDateSchema = z.preprocess((value) => value === '1', z.boolean());

export const listingPageSchema = z.coerce.number().int().min(1).catch(1);

export function listingPerPageSchema({ options, defaultPerPage }: ListingPaging) {
  return z.coerce
    .number()
    .int()
    .catch(defaultPerPage)
    .transform((value) => (options.includes(value) ? value : defaultPerPage));
}

/** `?sort=`: one of `ids`, else `defaultId` (missing or unknown). */
export function listingSortSchema<const T extends readonly [string, ...string[]]>(
  ids: T,
  defaultId: T[number],
) {
  return z.enum(ids).catch(defaultId);
}
