// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsCore from '@curvenote/scms-core';

const {
  dbGetSubmissionVersionForTransition,
  getValidTransition,
  saveStatusText,
  transition,
  trackEvent,
} = vi.hoisted(() => ({
  dbGetSubmissionVersionForTransition: vi.fn(),
  getValidTransition: vi.fn(),
  saveStatusText: vi.fn(),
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
  saveStatusText,
  sites: { submissions: { versions: { dbGetSubmissionVersionForTransition, transition } } },
}));

vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsCore>();
  return {
    askedFields: actual.askedFields,
    missingAskedText: actual.missingAskedText,
    getValidTransition,
    TrackEvent: { SUBMISSION_STATUS_CHANGED: 'Submission Status Changed' },
    scopes: { site: { submissions: { update: 'site:submissions:update' } } },
  };
});

import { action } from './route.js';

function postTransition(submissionVersionId: string, text: Record<string, string> = {}) {
  const formData = new FormData();
  formData.set('submissionVersionId', submissionVersionId);
  formData.set('status', 'PUBLISHED');
  for (const [name, value] of Object.entries(text)) {
    formData.set(name, value);
  }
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

const requestChanges = {
  name: 'request_changes',
  requiresJob: true,
  options: { asks: 'notes' },
};

describe('submissions transition action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    transition.mockResolvedValue({ id: 'sv-1', status: 'PUBLISHED' });
    getValidTransition.mockReturnValue({ name: 'publish', requiresJob: false });
  });

  it('transitions a submission version on the site in the URL', async () => {
    dbGetSubmissionVersionForTransition.mockResolvedValue(versionOnSite('site-a'));

    const result = await postTransition('sv-1');

    expect(result).toMatchObject({ success: true });
    expect(transition).toHaveBeenCalledOnce();
    expect(saveStatusText).not.toHaveBeenCalled();
  });

  it('saves the notes a transition asks for before the status change starts', async () => {
    dbGetSubmissionVersionForTransition.mockResolvedValue(versionOnSite('site-a'));
    getValidTransition.mockReturnValue(requestChanges);

    const result = await postTransition('sv-1', { notes: '  Add the ethics statement ' });

    expect(result).toMatchObject({ success: true });
    expect(saveStatusText).toHaveBeenCalledWith('sv-1', {
      transition: 'request_changes',
      fields: { notes: 'Add the ethics statement' },
    });
    expect(saveStatusText.mock.invocationCallOrder[0]).toBeLessThan(
      transition.mock.invocationCallOrder[0],
    );
  });

  it('refuses a transition whose asked notes are blank, and saves and transitions nothing', async () => {
    dbGetSubmissionVersionForTransition.mockResolvedValue(versionOnSite('site-a'));
    getValidTransition.mockReturnValue(requestChanges);

    const result = await postTransition('sv-1', { notes: '   ' });

    expect(result).toMatchObject({
      init: { status: 400 },
      data: { error: { message: 'Missing Notes for the author' } },
    });
    expect(saveStatusText).not.toHaveBeenCalled();
    expect(transition).not.toHaveBeenCalled();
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
