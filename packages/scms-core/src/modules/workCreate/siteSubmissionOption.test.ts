// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { ClientExtension } from '../extensions/types.js';
import { scopes } from '../../scopes.js';
import { BUILTIN_ARTICLE_WORK_CREATE_OPTION } from './builtinArticleOption.js';
import { resolveWorkCreateOptionFromMetadata } from './resolveWorkCreateOption.js';
import { isOnCreateFormPath, resolveDraftResumePath } from './resumeDraft.js';
import {
  siteSubmissionMetadataKey,
  siteSubmissionStartPath,
  siteSubmissionWorkCreateOption,
} from './siteSubmissionOption.js';
import {
  getAllRegisteredWorkCreateOptions,
  getExtensionWorkCreateOptions,
} from './workCreateOptions.js';

const testSiteUpload = siteSubmissionWorkCreateOption({
  id: 'test-site-upload',
  label: 'Test site upload',
  description: 'Upload a manuscript and submit it to the site',
  siteName: 'test-site',
  order: 20,
  scopes: ['ext:test-site-bridge:feature'],
});

const testSiteBridge: ClientExtension = {
  id: 'test-site-bridge',
  name: 'Test site',
  description: 'Prepares uploads for the site',
  registerNavigation: () => [],
  getWorkCreateOptions: () => [testSiteUpload],
};

const options = [
  BUILTIN_ARTICLE_WORK_CREATE_OPTION,
  ...getAllRegisteredWorkCreateOptions([testSiteBridge]),
];

describe('siteSubmissionWorkCreateOption', () => {
  it("starts on the site's new-work path and resumes on its resume path", () => {
    expect(siteSubmissionStartPath('test-site')).toBe('/app/works/new/site/test-site');
    expect(testSiteUpload).toMatchObject({
      metadataKey: 'test-site',
      startPath: '/app/works/new/site/test-site',
      resumePath: '/app/works/:workId/site/test-site/resume/:workVersionId',
      formPathIncludes: '/site/test-site/',
      mode: 'standalone',
      order: 20,
    });
  });

  it("needs the scopes to create a draft work and upload its files, and the extension's own scopes", () => {
    // app:works:create-draft, not work:create: every USER holds work:create
    expect(testSiteUpload.scopes).toEqual([
      scopes.app.works.createDraft,
      scopes.app.works.upload,
      'ext:test-site-bridge:feature',
    ]);
  });

  it('is not offered for work:create alone, which every USER holds', () => {
    const config = { 'test-site-bridge': { routes: true } };
    const offered = (userScopes: string[]) =>
      getExtensionWorkCreateOptions(config, [testSiteBridge], userScopes).map(({ id }) => id);

    expect(
      offered([scopes.work.create, scopes.app.works.upload, 'ext:test-site-bridge:feature']),
    ).toEqual([]);
  });

  it("is offered only to users with every scope it needs, including the extension's", () => {
    const config = { 'test-site-bridge': { routes: true } };
    const canCreate = [scopes.app.works.createDraft, scopes.app.works.upload];
    const offered = (userScopes: string[]) =>
      getExtensionWorkCreateOptions(config, [testSiteBridge], userScopes).map(({ id }) => id);

    expect(offered(canCreate)).toEqual([]);
    expect(offered([...canCreate, 'ext:test-site-bridge:feature'])).toEqual(['test-site-upload']);
  });

  it("is the flow of a work version that carries the site's metadata key", () => {
    expect(
      resolveWorkCreateOptionFromMetadata({ 'test-site': {}, checks: { enabled: [] } }, options).id,
    ).toBe('test-site-upload');
  });

  it("keeps a draft-only work on the site's draft page", () => {
    expect(isOnCreateFormPath('/app/works/w1/site/test-site/submission/sv1', 'w1', options)).toBe(
      true,
    );
  });

  it('resumes a draft through the site resume path', async () => {
    const path = await resolveDraftResumePath({
      workId: 'w1',
      workVersionId: 'wv1',
      metadata: { 'test-site': {}, checks: { enabled: [] } },
      options,
    });
    expect(path).toBe('/app/works/w1/site/test-site/resume/wv1');
  });
});

describe('siteSubmissionMetadataKey', () => {
  it('is the key the option writes its start marker under', () => {
    expect(siteSubmissionMetadataKey('test-site')).toBe('test-site');
    expect(testSiteUpload.metadataKey).toBe(siteSubmissionMetadataKey('test-site'));
  });
});
