// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { siteInitials } from './siteInitials.js';

describe('siteInitials', () => {
  it('takes the first letter of each word, uppercased', () => {
    expect(siteInitials('Neuro Letters')).toBe('NL');
    expect(siteInitials('agrogeo 2026')).toBe('A2');
  });

  it('ignores extra spaces around and between words', () => {
    expect(siteInitials('  SciPy   Proceedings ')).toBe('SP');
  });
});
