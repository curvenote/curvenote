// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { getDoiHref, getNamedAuthors } from './SubmissionSummaryCard.utils.js';

describe('getNamedAuthors', () => {
  it('drops authors with empty or whitespace-only names', () => {
    expect(
      getNamedAuthors([
        { name: 'Ada Lovelace' },
        { name: '  ' },
        { name: '' },
        { name: 'Grace Hopper' },
      ]),
    ).toEqual([{ name: 'Ada Lovelace' }, { name: 'Grace Hopper' }]);
  });

  it('returns an empty array when authors is undefined', () => {
    expect(getNamedAuthors(undefined)).toEqual([]);
  });
});

describe('getDoiHref', () => {
  it('builds a resolver URL when a DOI is provided', () => {
    expect(getDoiHref('10.1234/example')).toBe('https://doi.org/10.1234/example');
  });

  it('returns undefined when no DOI is provided', () => {
    expect(getDoiHref(undefined)).toBeUndefined();
  });
});
