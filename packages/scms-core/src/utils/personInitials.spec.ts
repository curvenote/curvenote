// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { personInitials } from './personInitials.js';

describe('personInitials', () => {
  it('uses the first and last name initials for multi-word names', () => {
    expect(personInitials('Ada Lovelace')).toBe('AL');
    expect(personInitials('María José García')).toBe('MG');
  });

  it('uses the first two characters for single-word names', () => {
    expect(personInitials('Ada')).toBe('AD');
    expect(personInitials('support@curvenote.com')).toBe('SU');
  });

  it('returns an empty string for whitespace-only names', () => {
    expect(personInitials('   ')).toBe('');
  });

  it('ignores extra whitespace between name parts', () => {
    expect(personInitials('  Grace   Hopper  ')).toBe('GH');
  });

  it('ignores notes in parentheses after the name', () => {
    expect(personInitials('Steve (staging ADMIN)')).toBe('ST');
    expect(personInitials('Mike Morrison (STAGING USER)')).toBe('MM');
  });
});
