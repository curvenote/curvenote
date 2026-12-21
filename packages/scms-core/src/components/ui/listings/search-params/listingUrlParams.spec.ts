// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import {
  LISTING_SEARCH_MIN_LENGTH,
  clearListingFilters,
  computeDatePresetRange,
  hasActiveListingFilters,
  matchPresetForRange,
  parseListingCsv,
  setListingCsvParam,
  setListingDateParams,
  setListingParam,
} from './listingUrlParams.js';

describe('listingUrlParams: URL helpers', () => {
  it('setListingParam writes a value and always resets page to 1', () => {
    const before = new URLSearchParams('page=4&q=stale');
    const after = setListingParam(before, 'q', 'fresh');
    expect(after.get('q')).toBe('fresh');
    expect(after.get('page')).toBeNull();
  });

  it('setListingParam deletes the key when value is empty', () => {
    const before = new URLSearchParams('q=something&page=3');
    const after = setListingParam(before, 'q', '');
    expect(after.get('q')).toBeNull();
    expect(after.get('page')).toBeNull();
  });

  it('setListingParam deletes the key when value is undefined', () => {
    const before = new URLSearchParams('from=2024-01-01&page=2');
    const after = setListingParam(before, 'from', undefined);
    expect(after.get('from')).toBeNull();
    expect(after.get('page')).toBeNull();
  });

  it('parseListingCsv splits and drops empty entries', () => {
    expect(parseListingCsv('a,,b,c,,')).toEqual(['a', 'b', 'c']);
  });

  it('parseListingCsv returns [] for missing or empty values', () => {
    expect(parseListingCsv(null)).toEqual([]);
    expect(parseListingCsv('')).toEqual([]);
  });

  it('setListingCsvParam joins values and clears the key when empty', () => {
    const empty = setListingCsvParam(new URLSearchParams('page=3&kindIds=x'), 'kindIds', []);
    expect(empty.get('kindIds')).toBeNull();
    expect(empty.get('page')).toBeNull();

    const populated = setListingCsvParam(new URLSearchParams(), 'kindIds', ['a', 'b']);
    expect(populated.get('kindIds')).toBe('a,b');
  });

  it('setListingCsvParam keeps an empty selection as a present param with keepEmpty', () => {
    const before = new URLSearchParams('statuses=PENDING&page=3&sort=recent_created');
    const kept = setListingCsvParam(before, 'statuses', [], { keepEmpty: true });
    expect(kept.has('statuses')).toBe(true);
    expect(kept.get('statuses')).toBe('');
    expect(kept.get('page')).toBeNull();
    expect(kept.get('sort')).toBe('recent_created');

    const removed = setListingCsvParam(before, 'statuses', []);
    expect(removed.has('statuses')).toBe(false);
  });

  it('keepEmpty does not affect a non-empty selection', () => {
    const next = setListingCsvParam(new URLSearchParams(), 'statuses', ['PENDING'], {
      keepEmpty: true,
    });
    expect(next.get('statuses')).toBe('PENDING');
  });

  it('clearListingFilters removes the filter keys, writes keys with a default empty, and drops page', () => {
    const params = new URLSearchParams('q=okafor&siteIds=test-site&groups=attention&page=3&sort=x');
    const next = clearListingFilters(params, {
      keys: ['q', 'siteIds', 'groups'],
      defaults: { groups: ['attention'] },
    });
    expect(next.toString()).toBe('sort=x&groups=');
  });

  it('hasActiveListingFilters ignores keys outside the filters and present-but-empty values', () => {
    const filters = { keys: ['q', 'groups'] };
    expect(hasActiveListingFilters(new URLSearchParams('sort=x&groups='), filters)).toBe(false);
    expect(hasActiveListingFilters(new URLSearchParams('q=okafor'), filters)).toBe(true);
  });
});

describe('listingUrlParams: search', () => {
  it('exposes a trigram-friendly minimum length of 3', () => {
    // Trigrams are 3-character n-grams, so the GIN trigram indexes can only
    // accelerate substrings of length >= 3. Both the input and the loader
    // schema rely on this constant.
    expect(LISTING_SEARCH_MIN_LENGTH).toBe(3);
  });
});

describe('listingUrlParams: date math', () => {
  const fixedNow = new Date(2026, 4, 15); // local time May 15 2026

  it('computeDatePresetRange("today") collapses from === to', () => {
    const range = computeDatePresetRange('today', fixedNow);
    expect(range).toEqual({ from: '2026-05-15', to: '2026-05-15' });
  });

  it('computeDatePresetRange("past_week") goes back 7 days', () => {
    const range = computeDatePresetRange('past_week', fixedNow);
    expect(range).toEqual({ from: '2026-05-08', to: '2026-05-15' });
  });

  it('computeDatePresetRange("past_month") goes back one calendar month', () => {
    const range = computeDatePresetRange('past_month', fixedNow);
    expect(range).toEqual({ from: '2026-04-15', to: '2026-05-15' });
  });

  it('computeDatePresetRange("past_year") goes back one calendar year', () => {
    const range = computeDatePresetRange('past_year', fixedNow);
    expect(range).toEqual({ from: '2025-05-15', to: '2026-05-15' });
  });

  it('computeDatePresetRange("past_month") clamps the day when the target month is shorter', () => {
    // Regression: a naive `setMonth(getMonth() - 1)` on May 31 tries to
    // build April 31, which JS Date silently rolls forward to May 1 —
    // putting `from` *after* the start of the current month. The correct
    // behaviour is to clamp to the last day of the target month
    // (2026-04-30 here).
    const may31 = new Date(2026, 4, 31); // local May 31 2026
    expect(computeDatePresetRange('past_month', may31)).toEqual({
      from: '2026-04-30',
      to: '2026-05-31',
    });

    // March 31 → February (28 days in 2026)
    const mar31 = new Date(2026, 2, 31);
    expect(computeDatePresetRange('past_month', mar31)).toEqual({
      from: '2026-02-28',
      to: '2026-03-31',
    });

    // March 31 in a leap year → February 29
    const mar31Leap = new Date(2024, 2, 31);
    expect(computeDatePresetRange('past_month', mar31Leap)).toEqual({
      from: '2024-02-29',
      to: '2024-03-31',
    });
  });

  it('computeDatePresetRange("past_year") clamps Feb 29 of a leap year to Feb 28 of the prior year', () => {
    // Regression: a naive `setFullYear(getFullYear() - 1)` on Feb 29 of a
    // leap year tries to build Feb 29 of the prior (non-leap) year, which
    // JS Date silently rolls forward to March 1.
    const feb29 = new Date(2024, 1, 29); // local Feb 29 2024 (leap)
    expect(computeDatePresetRange('past_year', feb29)).toEqual({
      from: '2023-02-28',
      to: '2024-02-29',
    });
  });

  it('matchPresetForRange returns "anytime" when neither bound is set', () => {
    expect(matchPresetForRange(undefined, undefined, fixedNow)).toBe('anytime');
  });

  it('matchPresetForRange recognises today / past_week / past_month / past_year', () => {
    const week = computeDatePresetRange('past_week', fixedNow);
    expect(matchPresetForRange(week.from, week.to, fixedNow)).toBe('past_week');

    const today = computeDatePresetRange('today', fixedNow);
    expect(matchPresetForRange(today.from, today.to, fixedNow)).toBe('today');

    const month = computeDatePresetRange('past_month', fixedNow);
    expect(matchPresetForRange(month.from, month.to, fixedNow)).toBe('past_month');

    const year = computeDatePresetRange('past_year', fixedNow);
    expect(matchPresetForRange(year.from, year.to, fixedNow)).toBe('past_year');
  });

  it('matchPresetForRange falls back to "custom" when "to" is not today', () => {
    expect(matchPresetForRange('2024-01-01', '2024-01-15', fixedNow)).toBe('custom');
  });
});

describe('setListingDateParams', () => {
  it('writes a range, clears no-date and resets the page', () => {
    const prev = new URLSearchParams('page=3&unpublishedOnly=1');
    const next = setListingDateParams(
      prev,
      { from: '2026-01-01', to: '2026-01-31' },
      'unpublishedOnly',
    );
    expect(next.toString()).toBe('from=2026-01-01&to=2026-01-31');
  });

  it('switching to no date clears the range', () => {
    const prev = new URLSearchParams('from=2026-01-01&to=2026-01-31');
    expect(setListingDateParams(prev, { noDate: true }, 'unpublishedOnly').toString()).toBe(
      'unpublishedOnly=1',
    );
  });

  it('an empty value clears the date filter', () => {
    expect(setListingDateParams(new URLSearchParams('from=2026-01-01&q=x'), {}).toString()).toBe(
      'q=x',
    );
  });
});
