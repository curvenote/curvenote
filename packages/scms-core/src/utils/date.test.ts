// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { hyphenatedFromDate, toExclusiveDateUpperBound, utcDayFromDate } from './date.js';

describe('utcDayFromDate', () => {
  const originalTz = process.env.TZ;

  beforeEach(() => {
    process.env.TZ = 'America/Los_Angeles';
  });

  afterEach(() => {
    process.env.TZ = originalTz;
  });

  it('returns the UTC calendar day where the local day is the day before', () => {
    const date = new Date('2026-06-19');
    expect(hyphenatedFromDate(date)).toBe('2026-06-18');
    expect(utcDayFromDate(date)).toBe('2026-06-19');
  });

  it('returns the UTC calendar day for a timestamp late in the local day', () => {
    expect(utcDayFromDate(new Date('2026-06-19T23:30:00-07:00'))).toBe('2026-06-20');
  });
});

describe('toExclusiveDateUpperBound', () => {
  it('returns the start of the next day, across month, year and leap-day ends', () => {
    expect(toExclusiveDateUpperBound('2024-01-31')).toBe('2024-02-01');
    expect(toExclusiveDateUpperBound('2024-12-31')).toBe('2025-01-01');
    expect(toExclusiveDateUpperBound('2024-02-28')).toBe('2024-02-29');
  });
});
