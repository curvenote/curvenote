// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { CURVENOTE_OWNER_NAME, methodLabel, prefixOwner, statusPresentation } from './doi.utils.js';

describe('statusPresentation', () => {
  test.each([
    ['PENDING_ROLE', 'Waiting for Crossref role', 'warning'],
    ['ACTIVE', 'Active', 'success'],
  ])('%s', (status, label, variant) => {
    expect(statusPresentation(status)).toMatchObject({ label, variant });
  });

  test('falls back to a neutral badge for a status it does not know', () => {
    expect(statusPresentation('SOMETHING_NEW')).toMatchObject({
      label: 'SOMETHING_NEW',
      variant: 'neutral',
    });
  });
});

describe('methodLabel', () => {
  test('names both modes as the design does', () => {
    expect(methodLabel('CURVENOTE_PREFIX')).toBe('Curvenote-managed');
    expect(methodLabel('CUSTOM_PREFIX')).toBe('Organization-managed');
  });
});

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
