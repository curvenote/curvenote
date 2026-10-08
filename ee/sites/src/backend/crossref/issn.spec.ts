// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { normalizeIssn } from './issn.js';

describe('normalizeIssn', () => {
  it.each([
    ['2049-3630', '2049-3630'],
    ['20493630', '2049-3630'],
    [' 2434-561x ', '2434-561X'],
    ['1431-9276', '1431-9276'],
  ])('accepts %s as %s', (raw, expected) => {
    expect(normalizeIssn(raw)).toBe(expected);
  });

  it.each(['0317-8472', '2049-363', 'ABCD-EFGH', '2049-36300'])('rejects %s', (raw) => {
    expect(normalizeIssn(raw)).toBeNull();
  });
});
