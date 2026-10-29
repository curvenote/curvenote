// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { ui } from '@curvenote/scms-core';
import {
  LISTING_SORTS,
  LISTING_SORTS_AWAITING_DENORMALISATION,
  LISTING_STATUS_DEFAULT_IDS,
  LISTING_STATUS_IDS,
  LISTING_STATUS_OPTIONS,
  LISTING_STATUS_PRESETS,
  SUBMISSION_LISTING_FILTERS,
} from './listingParams.js';

const { parseListingCsv, setListingCsvParam } = ui;

const clearListingFilters = (searchParams: URLSearchParams) =>
  ui.clearListingFilters(searchParams, SUBMISSION_LISTING_FILTERS);
const hasActiveListingFilters = (searchParams: URLSearchParams) =>
  ui.hasActiveListingFilters(searchParams, SUBMISSION_LISTING_FILTERS);

describe('listingParams: sort taxonomy', () => {
  it('marks the denormalisation-awaiting sorts as a subset of all sorts', () => {
    for (const sort of LISTING_SORTS_AWAITING_DENORMALISATION) {
      expect((LISTING_SORTS as readonly string[]).includes(sort)).toBe(true);
    }
  });

  it('keeps the disabled sorts in sync with the database builders', () => {
    // If this changes, also update the cases in db.server.ts buildListing*OrderBy.
    expect(LISTING_SORTS_AWAITING_DENORMALISATION).toEqual(new Set(['recent_activity']));
  });
});

describe('listingParams: URL helpers', () => {
  it('clearListingFilters wipes only the filter / search params and page', () => {
    const before = new URLSearchParams(
      'q=foo&kindIds=a&collectionIds=b&tagIds=t&statuses=PENDING&from=2024-01-01&to=2024-01-31&unpublishedOnly=1&page=4&sort=recent_created&perPage=30',
    );
    const after = clearListingFilters(before);
    expect(after.get('q')).toBeNull();
    expect(after.get('kindIds')).toBeNull();
    expect(after.get('collectionIds')).toBeNull();
    expect(after.get('tagIds')).toBeNull();
    // `statuses` has a default, so clearing states "All" explicitly.
    expect(after.get('statuses')).toBe('');
    expect(after.get('from')).toBeNull();
    expect(after.get('to')).toBeNull();
    expect(after.get('unpublishedOnly')).toBeNull();
    expect(after.get('page')).toBeNull();
    // sort and perPage are preserved.
    expect(after.get('sort')).toBe('recent_created');
    expect(after.get('perPage')).toBe('30');
  });

  it('hasActiveListingFilters reports true for any of the tracked params', () => {
    expect(hasActiveListingFilters(new URLSearchParams())).toBe(false);
    expect(hasActiveListingFilters(new URLSearchParams('sort=recent_created'))).toBe(false);
    expect(hasActiveListingFilters(new URLSearchParams('q=foo'))).toBe(true);
    expect(hasActiveListingFilters(new URLSearchParams('kindIds=a'))).toBe(true);
    expect(hasActiveListingFilters(new URLSearchParams('collectionIds=b'))).toBe(true);
    expect(hasActiveListingFilters(new URLSearchParams('tagIds=t'))).toBe(true);
    expect(hasActiveListingFilters(new URLSearchParams('statuses=PENDING'))).toBe(true);
    expect(hasActiveListingFilters(new URLSearchParams('from=2024-01-01'))).toBe(true);
    expect(hasActiveListingFilters(new URLSearchParams('to=2024-01-31'))).toBe(true);
    expect(hasActiveListingFilters(new URLSearchParams('unpublishedOnly=1'))).toBe(true);
  });

  it('treats tagIds as a CSV param key like kindIds', () => {
    expect(parseListingCsv(new URLSearchParams('tagIds=a,,b,').get('tagIds'))).toEqual(['a', 'b']);

    const populated = setListingCsvParam(new URLSearchParams('page=2'), 'tagIds', ['a', 'b']);
    expect(populated.get('tagIds')).toBe('a,b');
    expect(populated.get('page')).toBeNull();
  });

  it('a present-but-empty statuses param is not an active filter', () => {
    expect(hasActiveListingFilters(new URLSearchParams('statuses='))).toBe(false);
  });
});

describe('listingParams: status taxonomy', () => {
  it('exposes a non-empty set of status options', () => {
    expect(LISTING_STATUS_OPTIONS.length).toBeGreaterThan(0);
  });

  it('every option appears in LISTING_STATUS_IDS', () => {
    for (const option of LISTING_STATUS_OPTIONS) {
      expect(LISTING_STATUS_IDS.has(option.id)).toBe(true);
    }
    expect(LISTING_STATUS_IDS.size).toBe(LISTING_STATUS_OPTIONS.length);
  });

  it('excludes DRAFT and INCOMPLETE (already filtered by Submission.is_listed)', () => {
    expect(LISTING_STATUS_IDS.has('DRAFT')).toBe(false);
    expect(LISTING_STATUS_IDS.has('INCOMPLETE')).toBe(false);
  });

  it('offers exactly the curated six-status set', () => {
    expect(LISTING_STATUS_OPTIONS.map((option) => option.id)).toEqual([
      'PENDING',
      'APPROVED',
      'PUBLISHED',
      'UNPUBLISHED',
      'RETRACTED',
      'REJECTED',
    ]);
  });

  it('excludes transitional and workflow-specific statuses', () => {
    // PUBLISHING / UNPUBLISHING are transient job states; IN_REVIEW is
    // workflow-specific and deliberately omitted until product feedback shows
    // demand. See the comment block in listingParams.ts.
    for (const id of ['PUBLISHING', 'UNPUBLISHING', 'IN_REVIEW']) {
      expect(LISTING_STATUS_IDS.has(id)).toBe(false);
    }
  });

  it('presets and the default only reference offered statuses', () => {
    for (const preset of LISTING_STATUS_PRESETS) {
      for (const id of preset.ids) expect(LISTING_STATUS_IDS.has(id)).toBe(true);
    }
    for (const id of LISTING_STATUS_DEFAULT_IDS) expect(LISTING_STATUS_IDS.has(id)).toBe(true);
  });

  it('defines the Active and Inactive presets, and defaults to Active', () => {
    expect(LISTING_STATUS_PRESETS).toEqual([
      { label: 'Active', ids: ['PENDING', 'PUBLISHED'] },
      { label: 'Inactive', ids: ['UNPUBLISHED', 'RETRACTED', 'REJECTED'] },
    ]);
    expect([...LISTING_STATUS_DEFAULT_IDS]).toEqual(['PENDING', 'PUBLISHED']);
  });
});
