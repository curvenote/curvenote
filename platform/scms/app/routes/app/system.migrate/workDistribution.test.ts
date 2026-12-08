/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, test } from 'vitest';
import {
  GROUP_BY_OPTIONS,
  GROUP_BY_VALUES,
  bucketLabel,
  buildDistribution,
  dateRangeBounds,
  defaultWorkDistributionParams,
  parseWorkDistributionParams,
  type RawDistribution,
} from './workDistribution';

const NOW = new Date('2026-12-01T10:00:00.000Z');
const parse = (query: string) => parseWorkDistributionParams(new URLSearchParams(query), NOW);

describe('parseWorkDistributionParams', () => {
  test('no params: month over the last 12 months', () => {
    expect(parse('')).toEqual({ groupBy: 'month', from: '2025-12-01', to: '2026-12-01' });
    expect(defaultWorkDistributionParams(NOW)).toEqual(parse(''));
  });

  test.each(GROUP_BY_VALUES)('accepts groupBy=%s', (groupBy) => {
    expect(parse(`groupBy=${groupBy}`).groupBy).toBe(groupBy);
  });

  test('the form offers exactly the values the loader accepts', () => {
    expect(GROUP_BY_OPTIONS.map((o) => o.value)).toEqual([...GROUP_BY_VALUES]);
  });

  test('an unknown groupBy falls back to month', () => {
    expect(parse('groupBy=year').groupBy).toBe('month');
    expect(parse('groupBy=').groupBy).toBe('month');
  });

  test('valid dates are kept', () => {
    expect(parse('groupBy=user&from=2026-01-15&to=2026-02-28')).toEqual({
      groupBy: 'user',
      from: '2026-01-15',
      to: '2026-02-28',
    });
  });

  test('an empty date is an open end, a missing one is the default', () => {
    expect(parse('from=&to=')).toMatchObject({ from: null, to: null });
    expect(parse('from=2026-03-01')).toMatchObject({ from: '2026-03-01', to: '2026-12-01' });
    expect(parse('to=2026-03-01')).toMatchObject({ from: '2025-12-01', to: '2026-03-01' });
  });

  test.each(['2026-02-30', '2026-13-01', '26-1-1', 'yesterday', '2026-01-01T00:00:00Z'])(
    'an invalid date %s falls back to its default',
    (bad) => {
      expect(parse(`from=${bad}`).from).toBe('2025-12-01');
      expect(parse(`to=${bad}`).to).toBe('2026-12-01');
    },
  );

  test('a range that ends before it starts falls back to the default range', () => {
    expect(parse('groupBy=site&from=2026-05-01&to=2026-04-01')).toEqual({
      groupBy: 'site',
      from: '2025-12-01',
      to: '2026-12-01',
    });
  });
});

describe('dateRangeBounds', () => {
  test('from is the start of its day, to is exclusive at the next midnight (UTC)', () => {
    const { from, toExclusive } = dateRangeBounds({ from: '2026-02-28', to: '2026-02-28' });
    expect(from?.toISOString()).toBe('2026-02-28T00:00:00.000Z');
    expect(toExclusive?.toISOString()).toBe('2026-03-01T00:00:00.000Z');
  });

  test('open ends are null', () => {
    expect(dateRangeBounds({ from: null, to: null })).toEqual({ from: null, toExclusive: null });
  });
});

describe('bucketLabel', () => {
  test('month is its key, week names its Monday', () => {
    expect(bucketLabel('month', '2026-11')).toBe('2026-11');
    expect(bucketLabel('week', '2026-11-30')).toBe('Week of 2026-11-30');
  });
});

const raw = (over: Partial<RawDistribution> = {}): RawDistribution => ({
  works: [],
  versions: [],
  submissions: [],
  statuses: [],
  totals: { works: 0, versions: 0, submissions: 0, worksSubmitted: 0, statuses: [] },
  ...over,
});

describe('buildDistribution', () => {
  test('merges the metrics of a group into one row, missing metrics are zero', () => {
    const { rows } = buildDistribution(
      'user',
      raw({
        works: [{ key: 'u1', count: 3 }],
        versions: [{ key: 'u1', count: 5 }],
        submissions: [
          { key: 'u1', count: 2, worksSubmitted: 1 },
          { key: 'u2', count: 4, worksSubmitted: 4 },
        ],
        statuses: [
          { key: 'u1', status: 'PUBLISHED', count: 2 },
          { key: 'u2', status: 'PENDING', count: 4 },
        ],
      }),
      new Map([
        ['u1', { label: 'Ada', secondary: 'ada@example.com' }],
        ['u2', { label: 'u2' }],
      ]),
    );
    expect(rows).toEqual([
      {
        key: 'u1',
        label: 'Ada',
        secondary: 'ada@example.com',
        works: 3,
        versions: 5,
        submissions: 2,
        worksSubmitted: 1,
        byStatus: { PUBLISHED: 2 },
      },
      {
        key: 'u2',
        label: 'u2',
        secondary: null,
        works: 0,
        versions: 0,
        submissions: 4,
        worksSubmitted: 4,
        byStatus: { PENDING: 4 },
      },
    ]);
  });

  test('status columns are the values that occur, sorted, including those only in the totals', () => {
    const result = buildDistribution(
      'site',
      raw({
        statuses: [
          { key: 's1', status: 'PUBLISHED', count: 1 },
          { key: 's1', status: 'DRAFT', count: 1 },
        ],
        totals: {
          works: 0,
          versions: 0,
          submissions: 2,
          worksSubmitted: 2,
          statuses: [
            { status: 'PUBLISHED', count: 1 },
            { status: 'DRAFT', count: 1 },
            { status: 'REJECTED', count: 0 },
          ],
        },
      }),
    );
    expect(result.statuses).toEqual(['DRAFT', 'PUBLISHED', 'REJECTED']);
  });

  test('the totals row is the distinct count, not the sum of the rows', () => {
    // one work submitted to two sites: a row each, one in the total
    const result = buildDistribution(
      'site',
      raw({
        works: [
          { key: 's1', count: 1 },
          { key: 's2', count: 1 },
        ],
        submissions: [
          { key: 's1', count: 1, worksSubmitted: 1 },
          { key: 's2', count: 1, worksSubmitted: 1 },
        ],
        totals: { works: 1, versions: 0, submissions: 2, worksSubmitted: 1, statuses: [] },
      }),
    );
    expect(result.rows.reduce((sum, row) => sum + row.works, 0)).toBe(2);
    expect(result.totals).toMatchObject({
      label: 'Total',
      works: 1,
      submissions: 2,
      worksSubmitted: 1,
    });
  });

  test('periods run oldest first and are labelled', () => {
    const result = buildDistribution(
      'week',
      raw({
        works: [
          { key: '2026-11-30', count: 1 },
          { key: '2026-11-23', count: 9 },
        ],
      }),
    );
    expect(result.rows.map((r) => r.label)).toEqual(['Week of 2026-11-23', 'Week of 2026-11-30']);
  });

  test('users and sites are ordered by works created, then name', () => {
    const result = buildDistribution(
      'site',
      raw({
        works: [
          { key: 'a', count: 1 },
          { key: 'b', count: 5 },
          { key: 'c', count: 1 },
        ],
      }),
      new Map([
        ['a', { label: 'Zed' }],
        ['b', { label: 'Beta' }],
        ['c', { label: 'Alpha' }],
      ]),
    );
    expect(result.rows.map((r) => r.label)).toEqual(['Beta', 'Alpha', 'Zed']);
  });

  test('a submission with no work is its own row when grouped by user', () => {
    const result = buildDistribution(
      'user',
      raw({ submissions: [{ key: null, count: 2, worksSubmitted: 0 }] }),
    );
    expect(result.rows[0]).toMatchObject({ key: null, label: 'No work', submissions: 2 });
  });

  test('a user missing from the lookup shows its id', () => {
    const result = buildDistribution('user', raw({ works: [{ key: 'gone', count: 1 }] }));
    expect(result.rows[0].label).toBe('gone');
  });
});
