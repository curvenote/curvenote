/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FormTemplate } from '@curvenote/scms-core';

const { createDraft, createOnSubmission, versionsCreate, notifySubmissionVersionCreated } =
  vi.hoisted(() => ({
    createDraft: vi.fn(),
    createOnSubmission: vi.fn(),
    versionsCreate: vi.fn(),
    notifySubmissionVersionCreated: vi.fn(async () => undefined),
  }));

vi.mock('@curvenote/scms-server', () => ({
  userCanSubmitToSite: vi.fn(),
  sites: {
    submissions: {
      drafts: { create: createDraft, createOnSubmission },
      versions: { create: versionsCreate, notifySubmissionVersionCreated },
    },
  },
}));

vi.mock('../../../extensions/server', () => ({ extensions: [] }));

const { submitToSiteDeps } = await import('./submitToSiteDeps.server');
const { SubmitToSiteConfigError } = await import('./submitToSite.server');

const article: FormTemplate = {
  id: 'curvenote-article',
  version: 1,
  title: 'Curvenote article',
  steps: [{ type: 'kind-and-collection', title: 'Categorize' }],
};

const siteCtx = { site: { name: 'neuro-letters' } } as never;
const tx = { submission: {} } as never;

function deps(pendingNotifications: Array<() => Promise<void>> = []) {
  return submitToSiteDeps({
    siteCtx,
    site: { collections: [], submissionKinds: [] },
    tx,
    workVersionId: 'wv-2',
    pendingNotifications,
  });
}

describe('submitToSiteDeps', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('opens a draft on the submission for the latest work version, in the transaction', async () => {
    createOnSubmission.mockResolvedValue({ id: 'sv-2' });

    expect(await deps().createDraftOnSubmission('submission-1', article)).toEqual({ id: 'sv-2' });
    expect(createOnSubmission).toHaveBeenCalledWith(siteCtx, 'submission-1', 'wv-2', article, tx);
  });

  it('adds a pending version and tells the editors only once the route flushes', async () => {
    versionsCreate.mockResolvedValue({ id: 'sv-2', dbo: { id: 'sv-2' } });
    const pending: Array<() => Promise<void>> = [];

    expect(await deps(pending).createSubmissionVersion('submission-1')).toEqual({ id: 'sv-2' });
    expect(notifySubmissionVersionCreated).not.toHaveBeenCalled();
    await Promise.all(pending.map((notify) => notify()));
    expect(notifySubmissionVersionCreated).toHaveBeenCalledWith(siteCtx, { id: 'sv-2' });
  });

  it('refuses a draft when the site has no open collection that accepts a kind', async () => {
    createDraft.mockResolvedValue(null);

    await expect(deps().createDraft(article)).rejects.toBeInstanceOf(SubmitToSiteConfigError);
  });
});
