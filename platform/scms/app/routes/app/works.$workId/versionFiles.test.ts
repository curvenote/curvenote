/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { getFileLabel, getVersionFiles, latestPublishedVersion } from './versionFiles';

describe('getVersionFiles', () => {
  it('returns no files when the version has none, as a MyST-only upload does', () => {
    expect(getVersionFiles({ metadata: {} })).toEqual({});
    expect(getVersionFiles({ metadata: { files: ['not-a-record'] } })).toEqual({});
  });
});

describe('getFileLabel', () => {
  it('prefers the original filename, then the name, then the key', () => {
    expect(getFileLabel('k1', { filename: 'manuscript.docx', name: 'stored-name' })).toBe(
      'manuscript.docx',
    );
    expect(getFileLabel('k2', { name: 'fig1.tiff' })).toBe('fig1.tiff');
    expect(getFileLabel('k3', null)).toBe('k3');
  });
});

describe('latestPublishedVersion', () => {
  it('is the newest version that is not a draft, or none', () => {
    const versions = [
      { id: 'v3', draft: true },
      { id: 'v2', draft: false },
      { id: 'v1', draft: false },
    ];
    expect(latestPublishedVersion(versions)?.id).toBe('v2');
    expect(latestPublishedVersion([{ id: 'v1', draft: true }])).toBeNull();
  });
});
