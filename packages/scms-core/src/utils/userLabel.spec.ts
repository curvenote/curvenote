// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { userLabel } from './userLabel.js';

describe('userLabel', () => {
  test('names a person by display name, then email, then the given fallback', () => {
    expect(userLabel({ display_name: 'Lindsey Okafor', email: 'l@x.org' })).toBe('Lindsey Okafor');
    expect(userLabel({ display_name: null, email: 'l@x.org' })).toBe('l@x.org');
    expect(userLabel({ display_name: null, email: null })).toBe('Unknown user');
    expect(userLabel({ display_name: null, email: null }, 'Unknown submitter')).toBe(
      'Unknown submitter',
    );
  });
});
