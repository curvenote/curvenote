// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect } from 'vitest';
import {
  validateAuthorsExist,
  validateAuthorsHaveAffiliations,
  validateAuthorsHaveOrcid,
  validateCorrespondingAuthor,
} from './authors';

describe('validateAuthorsExist', () => {
  test('fails with no authors', () => {
    expect(validateAuthorsExist([])).toEqual({
      status: 'fail',
      message: 'No authors found',
      help: 'Add authors to your project',
    });
  });

  test('passes and counts the authors', () => {
    const result = validateAuthorsExist([{ name: 'Wang' }, { name: 'Zhu' }]);
    expect(result.status).toBe('pass');
    expect(result.message).toBe('Found 2 authors');
  });
});

describe('validateCorrespondingAuthor', () => {
  test('cannot run without authors', () => {
    expect(validateCorrespondingAuthor([])).toMatchObject({
      status: 'error',
      cause: 'authors-exist',
    });
  });

  test('fails when no author is marked corresponding, even with emails', () => {
    expect(validateCorrespondingAuthor([{ name: 'Wang', email: 'wang@lab.org' }])).toEqual({
      status: 'fail',
      message: 'No author is marked as corresponding',
      help: 'Mark one author as corresponding and give them an email',
    });
  });

  test('fails when the author marked corresponding has no email', () => {
    expect(
      validateCorrespondingAuthor([
        { name: 'Li', corresponding: true },
        { name: 'Wang', email: 'wang@lab.org' },
      ]),
    ).toEqual({
      status: 'fail',
      message: 'Li is the corresponding author but has no email',
      help: 'Add an email for the corresponding author',
    });
  });

  test('passes for the marked author only', () => {
    const results = validateCorrespondingAuthor([
      { name: 'Wang', email: 'wang@lab.org' },
      { name: 'Zhu', email: 'zhu@lab.org', corresponding: true },
    ]);
    expect(results).toMatchObject({
      status: 'pass',
      message: 'Zhu is the corresponding author: <zhu@lab.org>',
    });
  });
});

describe('validateAuthorsHaveAffiliations', () => {
  test('reports each author', () => {
    const results = validateAuthorsHaveAffiliations([
      { name: 'Wang', affiliations: ['aff1'] },
      { name: 'Zhu' },
    ]);
    expect(results).toEqual([
      expect.objectContaining({ status: 'pass', message: 'Wang has an affiliation' }),
      expect.objectContaining({ status: 'fail', message: 'Zhu does not have an affiliation' }),
    ]);
  });
});

describe('validateAuthorsHaveOrcid', () => {
  test('reports each author', () => {
    const results = validateAuthorsHaveOrcid([
      { name: 'Wang', orcid: '0000-0002-1825-0097' },
      { name: 'Zhu' },
    ]);
    expect(results).toEqual([
      expect.objectContaining({ status: 'pass', message: 'Wang has an ORCID' }),
      expect.objectContaining({
        status: 'fail',
        message: 'Zhu does not have an ORCID',
        help: 'Add an ORCID to each author',
      }),
    ]);
  });

  test('treats a blank ORCID as missing', () => {
    expect(validateAuthorsHaveOrcid([{ name: 'Li', orcid: '  ' }])).toEqual([
      expect.objectContaining({ status: 'fail' }),
    ]);
  });

  test('errors when there are no authors', () => {
    expect(validateAuthorsHaveOrcid([])).toEqual(
      expect.objectContaining({
        status: 'error',
        message: 'No authors found',
        cause: 'authors-exist',
      }),
    );
  });
});
