/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { withSecureWorkContext, dbGetSite, dbGetDraftOnWorkVersion } = vi.hoisted(() => ({
  withSecureWorkContext: vi.fn(),
  dbGetSite: vi.fn(),
  dbGetDraftOnWorkVersion: vi.fn(),
}));

vi.mock('@curvenote/scms-server', () => ({
  withSecureWorkContext,
  sites: { dbGetSite, submissions: { drafts: { dbGetDraftOnWorkVersion } } },
}));

import { loader } from './route';

function resume(workVersionId: string) {
  return loader({
    request: new Request(
      `http://localhost/app/works/w_4f2a/site/test-site/resume/${workVersionId}`,
    ),
    params: { workId: 'w_4f2a', siteName: 'test-site', workVersionId },
  } as never).catch((thrown: unknown) => thrown);
}

describe('resume loader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withSecureWorkContext.mockResolvedValue({ work: { id: 'w_4f2a', versions: [{ id: 'wv_1' }] } });
    dbGetSite.mockResolvedValue({ id: 'site_test_site', name: 'test-site' });
  });

  it("opens the version's draft on the site", async () => {
    dbGetDraftOnWorkVersion.mockResolvedValue({ submissionVersionId: 'sv_1' });

    const response = (await resume('wv_1')) as Response;

    expect(response.headers.get('Location')).toBe(
      '/app/works/w_4f2a/site/test-site/submission/sv_1',
    );
  });

  it('opens the upload page when the version has no draft on the site', async () => {
    dbGetDraftOnWorkVersion.mockResolvedValue(null);

    const response = (await resume('wv_1')) as Response;

    expect(response.headers.get('Location')).toBe('/app/works/w_4f2a/upload/wv_1');
  });

  it("answers 404 for a version that isn't the work's", async () => {
    dbGetDraftOnWorkVersion.mockResolvedValue({ submissionVersionId: 'sv_other' });

    const response = (await resume('wv_other_work')) as Response;

    expect(response.status).toBe(404);
    expect(dbGetDraftOnWorkVersion).not.toHaveBeenCalled();
  });
});
