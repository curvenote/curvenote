// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { dbGetSubmissionVersionForTransition, transition, trackEvent } = vi.hoisted(() => ({
  dbGetSubmissionVersionForTransition: vi.fn(),
  transition: vi.fn(),
  trackEvent: vi.fn(),
}));

vi.mock('@curvenote/scms-server', () => ({
  withAppSiteContext: vi.fn(async () => ({
    site: { id: 'site-a', name: 'site-a' },
    trackEvent,
    analytics: { flush: vi.fn() },
  })),
  getConfiguredWorkflow: vi.fn(() => ({ name: 'SIMPLE' })),
  sites: { submissions: { versions: { dbGetSubmissionVersionForTransition, transition } } },
}));

vi.mock('@curvenote/scms-core', () => ({
  getValidTransition: vi.fn(() => ({ name: 'publish', requiresJob: false })),
  TrackEvent: { SUBMISSION_STATUS_CHANGED: 'Submission Status Changed' },
  scopes: { site: { submissions: { update: 'site:submissions:update' } } },
}));

import { action } from './route.js';

function postTransition(submissionVersionId: string) {
  const formData = new FormData();
  formData.set('submissionVersionId', submissionVersionId);
  formData.set('status', 'PUBLISHED');
  return action({
    request: new Request('http://localhost/app/sites/site-a/submissions', {
      method: 'POST',
      body: formData,
    }),
    params: { siteName: 'site-a' },
  } as never);
}

function versionOnSite(siteId: string) {
  return {
    id: 'sv-1',
    status: 'PENDING',
    submission: {
      id: 'sub-1',
      site_id: siteId,
      collection: { id: 'col-1', name: 'articles', workflow: 'SIMPLE' },
    },
  };
}

describe('submissions transition action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    transition.mockResolvedValue({ id: 'sv-1', status: 'PUBLISHED' });
  });

  it('transitions a submission version on the site in the URL', async () => {
    dbGetSubmissionVersionForTransition.mockResolvedValue(versionOnSite('site-a'));

    const result = await postTransition('sv-1');

    expect(result).toMatchObject({ success: true });
    expect(transition).toHaveBeenCalledOnce();
  });

  it("refuses another site's submission version as not found, and transitions nothing", async () => {
    dbGetSubmissionVersionForTransition.mockResolvedValue(versionOnSite('site-b'));

    const result = await postTransition('sv-1');

    expect(result).toMatchObject({
      init: { status: 404 },
      data: { error: { message: 'Submission version not found' } },
    });
    expect(transition).not.toHaveBeenCalled();
  });
});
