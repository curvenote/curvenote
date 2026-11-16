/* eslint-disable import/no-extraneous-dependencies */
import {
  manifestBanner,
  seoFieldForSlot,
  seoImageName,
  seoUploadConfig,
  submittedVersion,
  SEO_UPLOAD_SLOTS,
} from './seo.js';

describe('seoFieldForSlot', () => {
  it('maps each slot to its field', () => {
    expect(seoFieldForSlot(SEO_UPLOAD_SLOTS.thumbnail)).toBe('thumbnail');
    expect(seoFieldForSlot(SEO_UPLOAD_SLOTS.banner)).toBe('banner');
    expect(seoFieldForSlot('logo')).toBeUndefined();
    expect(seoFieldForSlot(null)).toBeUndefined();
  });
});

describe('seoImageName', () => {
  it('names the file after the field, with the extension of its type', () => {
    expect(seoImageName('thumbnail', 'image/png')).toBe('thumbnail.png');
    expect(seoImageName('banner', 'image/webp')).toBe('banner.webp');
    expect(seoImageName('banner', 'image/jpeg')).toBe('banner.jpg');
  });
  it('refuses a type the page does not take', () => {
    expect(seoImageName('thumbnail', 'text/html')).toBeUndefined();
    expect(seoImageName('thumbnail', 'image/svg+xml')).toBeUndefined();
  });
});

describe('seoUploadConfig', () => {
  it('knows the thumbnail and banner slots only', () => {
    expect(seoUploadConfig(SEO_UPLOAD_SLOTS.banner)?.label).toBe('Banner');
    expect(seoUploadConfig(SEO_UPLOAD_SLOTS.thumbnail)?.label).toBe('Thumbnail');
    expect(seoUploadConfig('logo')).toBeUndefined();
  });
});

describe('submittedVersion', () => {
  it('prefers the latest published version', () => {
    const v = submittedVersion([
      { id: '3', status: 'IN_REVIEW' },
      { id: '2', status: 'PUBLISHED' },
      { id: '1', status: 'PUBLISHED' },
    ]);
    expect(v?.id).toBe('2');
  });
  it('falls back to the latest', () => {
    expect(submittedVersion([{ id: '2', status: 'PENDING' }])?.id).toBe('2');
    expect(submittedVersion([])).toBeUndefined();
  });
});

describe('manifestBanner', () => {
  it('reads the project banner, optimized first', () => {
    expect(manifestBanner({ projects: [{ banner: 'a.png', bannerOptimized: 'a.webp' }] })).toBe(
      'a.webp',
    );
    expect(manifestBanner({ projects: [{ banner: 'a.png' }] })).toBe('a.png');
  });
  it('is undefined without one', () => {
    expect(manifestBanner(null)).toBeUndefined();
    expect(manifestBanner({ projects: [{}] })).toBeUndefined();
  });
});
