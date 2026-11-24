// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect } from 'vitest';
import { workContainsMyst } from './work.js';

const onCdn = { cdn: 'https://prv.curvenote.com/', cdn_key: 'abc.123' };

describe('workContainsMyst', () => {
  it('is true for MyST content', () => {
    expect(workContainsMyst({ ...onCdn, contains: ['myst'] })).toBe(true);
  });

  it('is true for a DOCX converted to MyST', () => {
    expect(workContainsMyst({ ...onCdn, contains: ['files', 'myst'] })).toBe(true);
  });

  it('treats a legacy upload without contents as MyST', () => {
    expect(workContainsMyst({ ...onCdn, contains: [] })).toBe(true);
    expect(workContainsMyst({ ...onCdn, contains: null })).toBe(true);
  });

  it('is false for content other than MyST', () => {
    expect(workContainsMyst({ ...onCdn, contains: ['meca'] })).toBe(false);
  });

  it('is false for a version that was never stored', () => {
    expect(workContainsMyst({ cdn: null, cdn_key: 'abc.123', contains: ['myst'] })).toBe(false);
    expect(workContainsMyst({ cdn: onCdn.cdn, cdn_key: null, contains: ['myst'] })).toBe(false);
  });

  it('is false when the CDN location is blank', () => {
    expect(workContainsMyst({ cdn: ' ', cdn_key: 'abc.123', contains: ['myst'] })).toBe(false);
    expect(workContainsMyst({ cdn: onCdn.cdn, cdn_key: ' ', contains: ['myst'] })).toBe(false);
  });
});
