// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { doiPrefix, normalizeDoi, sameDoi } from './doi.js';

describe('normalizeDoi', () => {
  it.each([
    ['10.69761/EM', '10.69761/EM'],
    ['  10.69761/EM  ', '10.69761/EM'],
    ['doi:10.69761/EM', '10.69761/EM'],
    ['https://doi.org/10.69761/EM', '10.69761/EM'],
    ['https://dx.doi.org/10.69761/EM/', '10.69761/EM'],
  ])('reduces %s to the bare DOI', (raw, expected) => {
    expect(normalizeDoi(raw)).toBe(expected);
  });

  it.each(['', '10.69761', '10.69761/', '11.69761/EM', '10.69761/E M', 'EM'])(
    'rejects %s',
    (raw) => {
      expect(normalizeDoi(raw)).toBeNull();
    },
  );
});

describe('doiPrefix', () => {
  it('returns the part before the first slash', () => {
    expect(doiPrefix('10.69761/EM/2024')).toBe('10.69761');
  });
});

describe('sameDoi', () => {
  it('ignores case, as Crossref does', () => {
    expect(sameDoi('10.69761/EM', '10.69761/em')).toBe(true);
    expect(sameDoi('10.69761/EM', '10.69761/EMX')).toBe(false);
  });
});
