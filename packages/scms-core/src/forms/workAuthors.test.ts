// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { readWorkAuthors } from './workAuthors.js';

const zhu = { name: 'Zhu', affiliations: ['aff1'] };

describe('readWorkAuthors', () => {
  it('keeps only author objects with a name', () => {
    expect(
      readWorkAuthors([null, 'Wang', { email: 'x@lab.org' }, { name: '  ' }, zhu], []),
    ).toEqual([zhu]);
  });

  it('keeps an author whose email is not a string, without the email', () => {
    expect(readWorkAuthors([{ name: 'Zhu', email: null }], [])).toEqual([{ name: 'Zhu' }]);
  });

  it('keeps the ORCID of each author', () => {
    expect(readWorkAuthors([{ name: 'Wang', orcid: '0000-0002-1825-0097' }], [])).toEqual([
      { name: 'Wang', orcid: '0000-0002-1825-0097' },
    ]);
  });

  it('falls back to the author names when no details are stored', () => {
    expect(readWorkAuthors([], ['Wang', ' ', 'Zhu'])).toEqual([{ name: 'Wang' }, { name: 'Zhu' }]);
  });
});
