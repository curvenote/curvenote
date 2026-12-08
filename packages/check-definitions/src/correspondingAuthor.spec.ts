// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect } from 'vitest';
import { correspondingAuthor, validateCorrespondingAuthorPhone } from './correspondingAuthor';

const wang = { name: 'Wang', email: 'wang@lab.example.edu', phone: '+1 617 555 0100' };
const zhu = { name: 'Zhu', email: 'zhu@lab.example.edu', corresponding: true };

describe('correspondingAuthor', () => {
  test('picks the author marked corresponding', () => {
    expect(correspondingAuthor([wang, zhu])).toBe(zhu);
  });

  test('finds none when no author is marked, even with emails', () => {
    expect(correspondingAuthor([{ name: 'Li' }, wang])).toBeUndefined();
  });

  test('keeps the author marked corresponding even without an email', () => {
    const li = { name: 'Li', corresponding: true };
    expect(correspondingAuthor([li, wang])).toBe(li);
  });

  test('finds none when no author has an email', () => {
    expect(correspondingAuthor([{ name: 'Li' }])).toBeUndefined();
  });
});

describe('validateCorrespondingAuthorPhone', () => {
  test('passes when the corresponding author has a phone', () => {
    expect(validateCorrespondingAuthorPhone([{ ...wang, corresponding: true }]).status).toBe(
      'pass',
    );
  });

  test('fails when the corresponding author has no phone', () => {
    expect(validateCorrespondingAuthorPhone([wang, zhu])).toEqual({
      status: 'fail',
      message: 'Zhu does not have a phone number',
      help: 'Add a phone number for the corresponding author',
    });
  });

  test('cannot run without a corresponding author', () => {
    expect(validateCorrespondingAuthorPhone([wang])).toMatchObject({
      status: 'error',
      message: 'No corresponding author found',
      cause: 'authors-corresponding',
    });
  });
});
