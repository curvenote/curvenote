/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { shouldLoadMystPackage } from './shouldLoadMystPackage';

describe('shouldLoadMystPackage', () => {
  it('loads on the first open', () => {
    expect(shouldLoadMystPackage('myst-package', 'idle', undefined)).toBe(true);
  });

  it('does not load when the accordion closes', () => {
    expect(shouldLoadMystPackage('', 'idle', undefined)).toBe(false);
  });

  it('does not load again once the outline is there', () => {
    expect(shouldLoadMystPackage('myst-package', 'idle', { pages: [], files: [] })).toBe(false);
  });

  it('does not start a second load while one is running', () => {
    expect(shouldLoadMystPackage('myst-package', 'loading', undefined)).toBe(false);
  });

  it('retries on reopen after a failure', () => {
    expect(shouldLoadMystPackage('myst-package', 'idle', { error: 'CDN down' })).toBe(true);
  });
});
