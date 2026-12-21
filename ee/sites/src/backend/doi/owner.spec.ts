// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { CURVENOTE_OWNER_NAME, prefixOwner } from './owner.js';

describe('prefixOwner', () => {
  test('is the organization that owns a custom prefix', () => {
    expect(prefixOwner({ mode: 'CUSTOM_PREFIX', prefix_owner: 'Microscopy Society' })).toBe(
      'Microscopy Society',
    );
  });

  test('is null when a custom prefix has no known owner', () => {
    expect(prefixOwner({ mode: 'CUSTOM_PREFIX', prefix_owner: null })).toBeNull();
  });

  test('is Curvenote for its own prefix', () => {
    expect(prefixOwner({ mode: 'CURVENOTE_PREFIX', prefix_owner: null })).toBe(
      CURVENOTE_OWNER_NAME,
    );
  });
});
