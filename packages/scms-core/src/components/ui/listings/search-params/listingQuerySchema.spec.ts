// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import {
  listingCsvSchema,
  listingCsvWithDefaultSchema,
  listingIsoDateSchema,
  listingNoDateSchema,
  listingPageSchema,
  listingPerPageSchema,
  listingSearchQuerySchema,
  listingSortSchema,
} from './listingQuerySchema.js';

describe('listingSearchQuerySchema', () => {
  it('trims the search and drops it under three characters', () => {
    expect(listingSearchQuerySchema.parse('  phase imaging ')).toBe('phase imaging');
    expect(listingSearchQuerySchema.parse('ok')).toBeUndefined();
    expect(listingSearchQuerySchema.parse(undefined)).toBeUndefined();
  });

  it('ignores a search over 200 characters instead of failing the page', () => {
    expect(listingSearchQuerySchema.parse('a'.repeat(200))).toHaveLength(200);
    expect(listingSearchQuerySchema.parse('a'.repeat(201))).toBeUndefined();
  });
});

describe('listingCsvSchema', () => {
  it('splits a CSV param and drops empty entries', () => {
    expect(listingCsvSchema.parse('s-test-site,,s-other-site,')).toEqual([
      's-test-site',
      's-other-site',
    ]);
    expect(listingCsvSchema.parse('')).toEqual([]);
    expect(listingCsvSchema.parse(undefined)).toEqual([]);
  });
});

describe('listingCsvWithDefaultSchema', () => {
  const statuses = listingCsvWithDefaultSchema(['PENDING', 'PUBLISHED']);

  it('uses the default when the param is absent', () => {
    expect(statuses.parse(undefined)).toEqual(['PENDING', 'PUBLISHED']);
  });

  it('reads a present-but-empty param as "All", not as the default', () => {
    expect(statuses.parse('')).toEqual([]);
  });

  it('splits a present param like any other CSV filter', () => {
    expect(statuses.parse('REJECTED,,RETRACTED')).toEqual(['REJECTED', 'RETRACTED']);
  });
});

describe('listingIsoDateSchema', () => {
  it('keeps a calendar date and drops anything else', () => {
    expect(listingIsoDateSchema.parse('2026-10-01')).toBe('2026-10-01');
    expect(listingIsoDateSchema.parse('2026-10-1')).toBeUndefined();
    expect(listingIsoDateSchema.parse('yesterday')).toBeUndefined();
  });

  it('drops dates that do not exist instead of rolling them into the next month', () => {
    expect(listingIsoDateSchema.parse('2024-02-29')).toBe('2024-02-29');
    expect(listingIsoDateSchema.parse('2026-02-31')).toBeUndefined();
    expect(listingIsoDateSchema.parse('2026-13-01')).toBeUndefined();
  });
});

describe('listingPageSchema', () => {
  it('falls back to page 1 for a missing, non-numeric or out-of-range page', () => {
    expect(listingPageSchema.parse('3')).toBe(3);
    expect(listingPageSchema.parse(undefined)).toBe(1);
    expect(listingPageSchema.parse('abc')).toBe(1);
    expect(listingPageSchema.parse('0')).toBe(1);
  });
});

describe('listingPerPageSchema', () => {
  const schema = listingPerPageSchema({ options: [25, 50, 100], defaultPerPage: 25 });

  it('keeps an offered value and falls back to the default otherwise', () => {
    expect(schema.parse('50')).toBe(50);
    expect(schema.parse('7')).toBe(25);
    expect(schema.parse('abc')).toBe(25);
    expect(schema.parse(undefined)).toBe(25);
  });
});

describe('listingNoDateSchema', () => {
  it('is on only for the 1 the date filter writes', () => {
    expect(listingNoDateSchema.parse('1')).toBe(true);
    expect(listingNoDateSchema.parse('true')).toBe(false);
    expect(listingNoDateSchema.parse('0')).toBe(false);
    expect(listingNoDateSchema.parse('')).toBe(false);
    expect(listingNoDateSchema.parse(undefined)).toBe(false);
  });
});

describe('listingSortSchema', () => {
  const sort = listingSortSchema(['newest', 'oldest'], 'newest');

  it('reads a known sort', () => {
    expect(sort.parse('oldest')).toBe('oldest');
  });

  it('falls back to the default when missing or unknown', () => {
    expect(sort.parse(undefined)).toBe('newest');
    expect(sort.parse('alphabetical')).toBe('newest');
  });
});
