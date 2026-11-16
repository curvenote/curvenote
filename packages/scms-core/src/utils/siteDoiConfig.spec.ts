// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import {
  SITE_DOI_CONFIG_MODE,
  SITE_DOI_CONFIG_STATUS,
  DOI_AUTHOR_TYPE,
  DOI_AUTHOR_TYPE_LABELS,
  DOI_CONTENT_TYPE_LABELS,
  isDoiAuthorType,
  isDoiContentType,
} from './siteDoiConfig.js';

describe('SiteDoiConfig constants', () => {
  test('mode matches the values documented on SiteDoiConfig.mode', () => {
    expect(Object.values(SITE_DOI_CONFIG_MODE)).toEqual(['CURVENOTE_PREFIX', 'CUSTOM_PREFIX']);
  });

  test('status matches the values documented on SiteDoiConfig.status', () => {
    expect(Object.values(SITE_DOI_CONFIG_STATUS)).toEqual(['PENDING_ROLE', 'ACTIVE']);
  });
});

describe('isDoiContentType', () => {
  test('accepts a DOI content type Curvenote has', () => {
    expect(isDoiContentType('PREPRINT')).toBe(true);
  });

  test.each([[null], [''], ['DATASET'], ['toString'], [42]])('rejects %j', (value) => {
    expect(isDoiContentType(value)).toBe(false);
  });
});

describe('DOI content types', () => {
  test('knows Journal Article, with a label for every type', () => {
    expect(isDoiContentType('JOURNAL_ARTICLE')).toBe(true);
    expect(DOI_CONTENT_TYPE_LABELS).toEqual({
      PREPRINT: 'Preprint',
      JOURNAL_ARTICLE: 'Journal Article',
    });
  });
});

describe('DOI author types', () => {
  test('match the values documented on SiteDoiAuthor.type', () => {
    expect(Object.values(DOI_AUTHOR_TYPE)).toEqual(['PERSON', 'ORGANIZATION']);
  });

  test('have a label for every type', () => {
    expect(DOI_AUTHOR_TYPE_LABELS).toEqual({ PERSON: 'Person', ORGANIZATION: 'Organization' });
  });

  test('accepts an author type', () => {
    expect(isDoiAuthorType('ORGANIZATION')).toBe(true);
  });

  test.each([[null], [''], ['organization'], ['toString'], [42]])('rejects %j', (value) => {
    expect(isDoiAuthorType(value)).toBe(false);
  });
});
