// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { cdnKeyFolders, cdnKeyPath, isPlainName, isUuid } from './cdnKeys.js';

/**
 * The UUID test and the folder-name checks that the upload commit, the private signing and the
 * `/sign` route make live in one module.
 */
describe('cdn key helpers', () => {
  it('isUuid takes a UUID in either case, and nothing around it', () => {
    expect(isUuid('0190c3a4-0000-7000-8000-00000000000a')).toBe(true);
    expect(isUuid('0190C3A4-0000-7000-8000-00000000000A')).toBe(true);
    expect(isUuid('0190c3a4-0000-7000-8000-00000000000a/x')).toBe(false);
    expect(isUuid(' 0190c3a4-0000-7000-8000-00000000000a')).toBe(false);
    expect(isUuid('sub')).toBe(false);
  });

  it('isPlainName refuses empty, dot and dot-dot names, also encoded, and separators', () => {
    for (const name of [
      '',
      '.',
      '..',
      '%2e',
      '%2E%2e',
      'a\\b',
      'a%2fb',
      'a%5cb',
      'a\u0000',
      'a%00',
    ]) {
      expect(isPlainName(name), name).toBe(false);
    }
    for (const name of ['a', 'paper.pdf', '50%.png', 'a b', '10.1101', '...x']) {
      expect(isPlainName(name), name).toBe(true);
    }
  });

  it('isPlainName still finds an encoded separator next to a bare %', () => {
    expect(isPlainName('a%2f%zz')).toBe(false);
  });

  it('isPlainName can refuse a bare % (a URL path must be valid percent-encoding)', () => {
    expect(isPlainName('50%.png', { barePercent: false })).toBe(false);
    expect(isPlainName('50%25.png', { barePercent: false })).toBe(true);
  });

  it('cdnKeyFolders reads every dot as a folder, as the CDN base URL does', () => {
    expect(cdnKeyFolders('abc.123')).toEqual(['abc', '123']);
    expect(cdnKeyFolders('Imported_Folder/May_2024/10.1101')).toEqual([
      'Imported_Folder',
      'May_2024',
      '10',
      '1101',
    ]);
  });

  it('cdnKeyPath compares keys by folder, whatever their case or dots', () => {
    expect(cdnKeyPath('Imported_Folder/May_2024/10.1101')).toBe('imported_folder/may_2024/10/1101');
    expect(cdnKeyPath('ABC.123/')).toBe('abc/123');
    expect(cdnKeyPath('/abc/123')).toBe('abc/123');
  });
});
