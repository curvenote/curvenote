// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { kindLacksDois, siteDoiContentTypes } from './contentTypes.js';

describe('siteDoiContentTypes', () => {
  it('offers only Preprint to a site without a journal', () => {
    expect(siteDoiContentTypes(false)).toEqual(['PREPRINT']);
  });

  it('offers Preprint first, then Journal Article, to a site with a journal', () => {
    expect(siteDoiContentTypes(true)).toEqual(['PREPRINT', 'JOURNAL_ARTICLE']);
  });
});

describe('kindLacksDois', () => {
  const post = { doiSetupStatus: 'ACTIVE', kindDoiContentType: null };

  it('is true for a kind without a DOI type on a site with DOIs set up', () => {
    expect(kindLacksDois(post)).toBe(true);
  });

  it('treats a stored value that is not a DOI type as no type', () => {
    expect(kindLacksDois({ ...post, kindDoiContentType: 'POSTED_CONTENT' })).toBe(true);
  });

  it('is false for a kind that gets DOIs', () => {
    expect(kindLacksDois({ ...post, kindDoiContentType: 'PREPRINT' })).toBe(false);
  });

  it('is false while the site has no active DOI setup', () => {
    expect(kindLacksDois({ ...post, doiSetupStatus: 'PENDING_ROLE' })).toBe(false);
    expect(kindLacksDois({ ...post, doiSetupStatus: null })).toBe(false);
  });
});
