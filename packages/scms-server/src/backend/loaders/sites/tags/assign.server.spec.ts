/* eslint-disable import/no-extraneous-dependencies */
import { describe, test, expect } from 'vitest';
import { validateTagLabel } from './assign.server.js';

describe('validateTagLabel', () => {
  test('returns the trimmed label and its derived name', () => {
    expect(validateTagLabel(' Blog Post ')).toEqual({ label: 'Blog Post', name: 'blog-post' });
  });

  test('rejects an empty label', () => {
    expect(() => validateTagLabel('  ')).toThrow(
      expect.objectContaining({ status: 400, statusText: 'tag label must be 1 to 32 characters' }),
    );
  });

  test('rejects a label whose derived name is too short', () => {
    expect(() => validateTagLabel('AI')).toThrow(
      expect.objectContaining({
        status: 400,
        statusText: 'tag "AI" is too short: a tag needs at least 3 letters or digits',
      }),
    );
  });
});
