// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect } from 'vitest';
import {
  validateAbstractExists,
  validateCompetingInterestsExist,
  validateFundingExists,
  validateLicenseExists,
  validateTitleExists,
} from './presence';

describe('validateTitleExists', () => {
  test('fails a blank title', () => {
    expect(validateTitleExists('  ')).toMatchObject({ status: 'fail', message: 'No title found' });
  });

  test('passes a title', () => {
    expect(validateTitleExists('A careful note-taking strategy').status).toBe('pass');
  });
});

describe('validateAbstractExists', () => {
  test('fails with no abstract', () => {
    expect(validateAbstractExists(undefined)).toEqual({
      status: 'fail',
      message: 'No abstract found',
      help: 'Add an abstract',
    });
  });

  test('passes an abstract', () => {
    expect(validateAbstractExists('Gardeners take notes.').status).toBe('pass');
  });
});

describe('validateFundingExists', () => {
  test('fails with no funding entries', () => {
    expect(validateFundingExists([])).toMatchObject({
      status: 'fail',
      message: 'No funding statement found',
    });
  });

  test('fails an entry with neither a statement nor awards', () => {
    expect(validateFundingExists([{ statement: ' ', awards: [] }]).status).toBe('fail');
  });

  test('passes a statement that the work received no funding', () => {
    expect(validateFundingExists([{ statement: 'Unfunded.' }]).status).toBe('pass');
  });

  test('passes an award without a statement', () => {
    expect(validateFundingExists([{ awards: [{ id: 'R01-GM12345' }] }]).status).toBe('pass');
  });
});

describe('validateLicenseExists', () => {
  test('fails with no license', () => {
    expect(validateLicenseExists(undefined)).toMatchObject({
      status: 'fail',
      message: 'No license found',
    });
  });

  test('passes a license', () => {
    expect(validateLicenseExists('CC-BY-4.0').status).toBe('pass');
  });
});

describe('validateCompetingInterestsExist', () => {
  test('fails with no statement', () => {
    expect(validateCompetingInterestsExist('')).toMatchObject({
      status: 'fail',
      message: 'No competing interests statement found',
    });
  });

  test('passes a statement that there are none', () => {
    expect(validateCompetingInterestsExist('Nothing to declare.').status).toBe('pass');
  });
});
