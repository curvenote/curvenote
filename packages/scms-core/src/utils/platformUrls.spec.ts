// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import {
  asPlatformMessageUrl,
  asSiteSubmissionUrl,
  asSiteWorkUrl,
  draftSubmissionPath,
  isSubmissionPagePath,
  platformMessageAppPath,
  siteSubmissionAppPath,
  siteWorkAppPath,
} from './platformUrls.js';

const asBaseUrl = (path: string) => `https://app.example.com${path}`;

describe('platformUrls', () => {
  it('siteSubmissionAppPath', () => {
    expect(siteSubmissionAppPath('some-site', 'sub-1')).toBe(
      '/app/sites/some-site/submissions/sub-1',
    );
  });

  it('asSiteSubmissionUrl', () => {
    expect(asSiteSubmissionUrl(asBaseUrl, 'some-site', 'sub-1')).toBe(
      'https://app.example.com/app/sites/some-site/submissions/sub-1',
    );
  });

  it('platform message paths', () => {
    expect(platformMessageAppPath('m1')).toBe('/app/platform/messages/m1');
    expect(asPlatformMessageUrl(asBaseUrl, 'm1')).toBe(
      'https://app.example.com/app/platform/messages/m1',
    );
  });

  it('site work paths', () => {
    expect(siteWorkAppPath('w1')).toBe('/app/works/w1');
    expect(asSiteWorkUrl(asBaseUrl, 'some-site', 'w1')).toBe(
      'https://app.example.com/app/works/w1',
    );
  });

  it('draft submission paths, with an optional step', () => {
    const ids = { workId: 'w1', siteName: 'test-site', submissionVersionId: 'sv1' };
    expect(draftSubmissionPath(ids)).toBe('/app/works/w1/site/test-site/submission/sv1');
    expect(draftSubmissionPath(ids, 1)).toBe('/app/works/w1/site/test-site/submission/sv1?step=2');
  });
});

describe('isSubmissionPagePath', () => {
  it("is a site's submission page, draft or submitted", () => {
    const path = draftSubmissionPath({
      workId: 'w_4f2a',
      siteName: 'test-site',
      submissionVersionId: 'sv_1',
    });
    expect(isSubmissionPagePath(path, 'w_4f2a')).toBe(true);
  });

  it('is not the resume address that leads there', () => {
    expect(isSubmissionPagePath('/app/works/w_4f2a/site/test-site/resume/wv_1', 'w_4f2a')).toBe(
      false,
    );
  });

  it("is not an extension's own site form", () => {
    expect(isSubmissionPagePath('/app/works/w_4f2a/site/other-site/deposit/wv_1', 'w_4f2a')).toBe(
      false,
    );
  });

  it('is not the upload form for a new version', () => {
    expect(isSubmissionPagePath('/app/works/w_4f2a/upload/wv_2', 'w_4f2a')).toBe(false);
  });

  it("is not another work's submission page", () => {
    expect(isSubmissionPagePath('/app/works/w_9c1d/site/test-site/submission/sv_1', 'w_4f2a')).toBe(
      false,
    );
  });
});
