// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect } from 'vitest';
import {
  validateAuthorsExist,
  validateAuthorsHaveAffiliations,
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

  test('fails when no author has an email', () => {
    expect(validateCorrespondingAuthor([{ name: 'Wang' }])).toMatchObject({
      status: 'fail',
      message: 'No authors provided an email',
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

  test('passes once for each author with an email', () => {
    const results = validateCorrespondingAuthor([
      { name: 'Wang', email: 'wang@lab.org' },
      { name: 'Zhu' },
    ]);
    expect(results).toEqual([
      expect.objectContaining({
        status: 'pass',
        message: 'Wang provided an email: <wang@lab.org>',
      }),
    ]);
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
