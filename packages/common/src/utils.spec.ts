// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import {
  getDate,
  formatDate,
  formatAuthors,
  formatAuthorsAsString,
  combinePlugins,
} from './utils.js';

describe('getDate', () => {
  it('returns the same Date instance when given a Date', () => {
    const d = new Date('2020-01-02T03:04:05.000Z');
    expect(getDate(d)).toBe(d);
  });

  it('parses an ISO string', () => {
    expect(getDate('2020-01-02T03:04:05.000Z').toISOString()).toBe('2020-01-02T03:04:05.000Z');
  });

  it('supports Firestore-style timestamps via toDate()', () => {
    const d = new Date('2021-06-07T08:09:10.000Z');
    expect(getDate({ toDate: () => d })).toBe(d);
  });

  it('returns a Date for undefined input', () => {
    expect(getDate(undefined)).toBeInstanceOf(Date);
  });
});

describe('formatDate', () => {
  it('formats a Date as an ISO string', () => {
    expect(formatDate(new Date('2020-01-02T03:04:05.000Z'))).toBe('2020-01-02T03:04:05.000Z');
  });

  it('formats a string via getDate', () => {
    expect(formatDate('2020-01-02T03:04:05.000Z')).toBe('2020-01-02T03:04:05.000Z');
  });

  it('returns a valid ISO string for undefined input', () => {
    expect(formatDate()).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });
});

describe('formatAuthors', () => {
  it('returns an empty array for no authors', () => {
    expect(formatAuthors()).toEqual([]);
  });

  it('wraps a single string author', () => {
    expect(formatAuthors('Jane Doe')).toEqual([{ name: 'Jane Doe' }]);
  });

  it('wraps a single author object and preserves orcid', () => {
    expect(formatAuthors({ name: 'Jane', orcid: '0000-0001' })).toEqual([
      { name: 'Jane', orcid: '0000-0001' },
    ]);
  });

  it('normalizes a mixed array of strings and objects', () => {
    expect(formatAuthors(['Ada', { name: 'Grace', orcid: '0000-0002' }])).toEqual([
      { name: 'Ada' },
      { name: 'Grace', orcid: '0000-0002' },
    ]);
  });
});

describe('formatAuthorsAsString', () => {
  it('joins author names with commas', () => {
    expect(formatAuthorsAsString(['Ada', 'Grace'])).toBe('Ada, Grace');
  });
});

describe('combinePlugins', () => {
  it('concatenates directives, roles, transforms, and checks across plugins', () => {
    const a = { directives: ['d1'], roles: ['r1'], transforms: [], checks: ['c1'] } as any;
    const b = { directives: ['d2'], roles: [], transforms: ['t1'], checks: [] } as any;
    expect(combinePlugins([a, b])).toEqual({
      directives: ['d1', 'd2'],
      roles: ['r1'],
      transforms: ['t1'],
      checks: ['c1'],
      renderers: [],
    });
  });

  it('returns a fully validated empty plugin', () => {
    expect(combinePlugins([])).toEqual({
      directives: [],
      roles: [],
      transforms: [],
      checks: [],
      renderers: [],
    });
  });

  it('combines renderers along with existing plugin fields', () => {
    const firstRenderer = { name: 'Panel', source: './panel.tsx' };
    const secondRenderer = { name: 'Figure', source: './figure.tsx' };

    const combined = combinePlugins([
      { renderers: [firstRenderer] },
      { renderers: [secondRenderer] },
    ]);

    expect(combined.renderers).toEqual([firstRenderer, secondRenderer]);
  });
});
