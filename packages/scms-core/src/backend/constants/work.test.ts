// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect } from 'vitest';
import { hasMystCdnPackage } from './work.js';

const onCdn = { cdn: 'https://prv.curvenote.com/', cdn_key: 'abc.123' };

describe('hasMystCdnPackage', () => {
  it('is true for MyST content on the CDN', () => {
    expect(hasMystCdnPackage({ ...onCdn, contains: ['myst'] })).toBe(true);
  });

  it('is true for a DOCX converted to MyST', () => {
    expect(hasMystCdnPackage({ ...onCdn, contains: ['files', 'myst'] })).toBe(true);
  });

  it('treats a legacy upload without contents as MyST', () => {
    expect(hasMystCdnPackage({ ...onCdn, contains: [] })).toBe(true);
    expect(hasMystCdnPackage({ ...onCdn, contains: null })).toBe(true);
  });

  it('is false for content other than MyST', () => {
    expect(hasMystCdnPackage({ ...onCdn, contains: ['meca'] })).toBe(false);
  });

  it('is false without a CDN location', () => {
    expect(hasMystCdnPackage({ cdn: null, cdn_key: 'abc.123', contains: ['myst'] })).toBe(false);
    expect(hasMystCdnPackage({ cdn: onCdn.cdn, cdn_key: null, contains: ['myst'] })).toBe(false);
  });

  it('is false when the CDN location is blank', () => {
    expect(hasMystCdnPackage({ cdn: ' ', cdn_key: 'abc.123', contains: ['myst'] })).toBe(false);
    expect(hasMystCdnPackage({ cdn: onCdn.cdn, cdn_key: ' ', contains: ['myst'] })).toBe(false);
  });
});
