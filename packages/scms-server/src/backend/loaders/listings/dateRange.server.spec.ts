// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { dateRangeSql } from './dateRange.server.js';

describe('dateRangeSql', () => {
  test('a window bounds the column from the start of `from` to the end of `to`', () => {
    const [lower, upper] = dateRangeSql('s.date_created', { from: '2026-10-01', to: '2026-10-14' });
    expect(lower.sql).toBe('s.date_created >= ?');
    expect(lower.values).toEqual(['2026-10-01']);
    expect(upper.sql).toBe('s.date_created < ?');
    expect(upper.values).toEqual(['2026-10-15']);
  });

  test('an open end adds no bound, and no dates add no conditions', () => {
    expect(dateRangeSql('s.date_published', { to: '2026-12-31' }).map((c) => c.values)).toEqual([
      ['2027-01-01'],
    ]);
    expect(dateRangeSql('s.date_published', {})).toEqual([]);
  });
});
