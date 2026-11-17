/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { userAvatarColor, userInitials } from './userAvatar.js';

describe('userInitials', () => {
  it('takes the first letters of the first and last words', () => {
    expect(userInitials('Ada Lovelace')).toBe('AL');
    expect(userInitials('Ada King Lovelace')).toBe('AL');
    expect(userInitials('ada')).toBe('A');
  });

  it('skips punctuation, so a bracketed word still gives a letter', () => {
    expect(userInitials('Local Admin (Everything)')).toBe('LE');
    expect(userInitials('"Jo" -- Smith')).toBe('JS');
  });

  it('gives a question mark when there is nothing to take', () => {
    expect(userInitials('')).toBe('?');
    expect(userInitials(null)).toBe('?');
    expect(userInitials(' (  ) ')).toBe('?');
  });
});

describe('userAvatarColor', () => {
  it('gives each user the same color every time', () => {
    expect(userAvatarColor('user-1')).toBe(userAvatarColor('user-1'));
  });

  it('spreads users across the colors', () => {
    const colors = new Set(Array.from({ length: 50 }, (_, i) => userAvatarColor(`user-${i}`)));
    expect(colors.size).toBeGreaterThan(3);
  });
});
