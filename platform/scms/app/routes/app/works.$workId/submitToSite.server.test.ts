/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import type { FormTemplate } from '@curvenote/scms-core';
import {
  SubmitToSiteForbiddenError,
  canSiteAcceptNewSubmission,
  getSubmitToSiteLatestVersionPolicyError,
  isAlreadySubmittedVersion,
  isSiteAvailableForWorkSubmit,
  SUBMIT_TO_SITE_LATEST_VERSION_ONLY_ERROR,
  submitWorkVersionToSite,
  workSiteSubmitLockKey,
  type SubmitToOffer,
} from './submitToSite.server';

const article: FormTemplate = {
  id: 'curvenote-article',
  version: 1,
  title: 'Curvenote article',
  steps: [{ type: 'kind-and-collection', title: 'Categorize' }],
};

const baseSite = {
  id: 'site-1',
  name: 'site-1',
  external: false,
  private: false,
  restricted: false,
};

const userWithoutSubmitScopes = {
  system_scopes: [],
  site_roles: [],
  roles: [],
  linkedAccounts: [],
  work_roles: [],
} as unknown as Parameters<typeof isSiteAvailableForWorkSubmit>[0];

function offer(overrides: Partial<SubmitToOffer> = {}): SubmitToOffer {
  return {
    workSubmittedSiteIds: new Set(),
    refusesCentralSubmit: () => false,
    submitsThroughExtension: () => false,
    ...overrides,
  };
}

const openSite = {
  ...baseSite,
  collections: [
    { id: 'collection-1', open: true, kindsInCollection: [{ kind: { id: 'kind-1' } }] },
  ],
  submissionKinds: [],
};

describe('submitToSite.server', () => {
  it('builds a stable work/site advisory lock key', () => {
    expect(workSiteSubmitLockKey('work-1', 'site-1')).toBe('work-site-submit:work-1:site-1');
  });

  it('allows submit when no work version is requested explicitly', () => {
    expect(getSubmitToSiteLatestVersionPolicyError(undefined, 'wv-latest')).toBeNull();
  });

  it('allows submit when the requested work version is the latest non-draft', () => {
    expect(getSubmitToSiteLatestVersionPolicyError('wv-latest', 'wv-latest')).toBeNull();
  });

  it('rejects submit when an older non-draft work version is requested', () => {
    expect(getSubmitToSiteLatestVersionPolicyError('wv-old', 'wv-latest')).toBe(
      SUBMIT_TO_SITE_LATEST_VERSION_ONLY_ERROR,
    );
  });

  it('requires a submission kind for new submissions', () => {
    expect(
      canSiteAcceptNewSubmission({
        collections: [
          {
            id: 'collection-1',
            open: true,
            kindsInCollection: [],
          },
        ],
        submissionKinds: [],
      }),
    ).toBe(false);

    expect(
      canSiteAcceptNewSubmission({
        collections: [
          {
            id: 'collection-1',
            open: true,
            kindsInCollection: [{ kind: { id: 'kind-1' } }],
          },
        ],
        submissionKinds: [],
      }),
    ).toBe(true);
  });

  it('allows sites with an existing work submission regardless of collection state', () => {
    const site = {
      ...baseSite,
      collections: [{ id: 'collection-1', open: false, kindsInCollection: [] }],
      submissionKinds: [],
    };
    expect(isSiteAvailableForWorkSubmit(userWithoutSubmitScopes, site, offer())).toBe(false);
    expect(
      isSiteAvailableForWorkSubmit(
        userWithoutSubmitScopes,
        site,
        offer({ workSubmittedSiteIds: new Set(['site-1']) }),
      ),
    ).toBe(true);
  });

  it('offers someone who cannot finish a draft only the sites an extension submits to', () => {
    const refuses = {
      refusesCentralSubmit: () => true,
      workSubmittedSiteIds: new Set(['site-1']),
    };
    expect(isSiteAvailableForWorkSubmit(userWithoutSubmitScopes, openSite, offer(refuses))).toBe(
      false,
    );
    expect(
      isSiteAvailableForWorkSubmit(
        userWithoutSubmitScopes,
        openSite,
        offer({ ...refuses, submitsThroughExtension: (name) => name === 'site-1' }),
      ),
    ).toBe(true);
  });

  it('offers someone who cannot finish a draft the sites that open no form', () => {
    const formOnOtherSite = offer({ refusesCentralSubmit: (name) => name === 'deposit-site' });
    expect(isSiteAvailableForWorkSubmit(userWithoutSubmitScopes, openSite, formOnOtherSite)).toBe(
      true,
    );
    expect(
      isSiteAvailableForWorkSubmit(
        userWithoutSubmitScopes,
        { ...openSite, name: 'deposit-site' },
        formOnOtherSite,
      ),
    ).toBe(false);
  });

  it('treats only finished submission versions as already submitted', () => {
    const version = { id: 'sv-1', work_version_id: 'wv-1', status: 'PENDING' };
    expect(isAlreadySubmittedVersion(version, 'wv-1')).toBe(true);
    expect(isAlreadySubmittedVersion({ ...version, status: 'DRAFT' }, 'wv-1')).toBe(false);
    expect(isAlreadySubmittedVersion({ ...version, status: 'INCOMPLETE' }, 'wv-1')).toBe(false);
    expect(isAlreadySubmittedVersion(version, 'wv-2')).toBe(false);
  });

  it('returns an existing submission version for an older work version after a newer one was submitted', async () => {
    const createDraftOnSubmission = vi.fn(async () => ({ id: 'sv-duplicate' }));
    const result = await submitWorkVersionToSite(
      {
        canFinishDraft: true,
        form: article,
        findExistingSubmission: async () => ({
          id: 'submission-1',
          versions: [{ id: 'sv-old', work_version_id: 'wv-1', status: 'PENDING' }],
        }),
      },
      {
        createSubmissionVersion: vi.fn(),
        createSubmission: vi.fn(),
        createDraftOnSubmission,
        createDraft: vi.fn(),
        reopenDraft: vi.fn(),
      },
      'wv-1',
      'public-site',
    );

    expect(result).toMatchObject({
      success: true,
      siteName: 'public-site',
      submissionVersionId: 'sv-old',
      alreadySubmitted: true,
    });
    expect(createDraftOnSubmission).not.toHaveBeenCalled();
  });

  it('opens a draft with the form when none exists for the work/site pair', async () => {
    const createDraft = vi.fn(async () => ({ id: 'sv-new' }));
    const result = await submitWorkVersionToSite(
      {
        canFinishDraft: true,
        form: article,
        findExistingSubmission: async () => null,
      },
      {
        createSubmissionVersion: vi.fn(),
        createSubmission: vi.fn(),
        createDraftOnSubmission: vi.fn(),
        createDraft,
        reopenDraft: vi.fn(),
      },
      'wv-1',
      'public-site',
    );

    expect(result).toMatchObject({
      success: true,
      siteName: 'public-site',
      submissionVersionId: 'sv-new',
    });
    expect(createDraft).toHaveBeenCalledWith(article);
  });

  it('submits straight away when no extension provides a form', async () => {
    const createDraft = vi.fn();
    const result = await submitWorkVersionToSite(
      { canFinishDraft: false, form: undefined, findExistingSubmission: async () => null },
      {
        createSubmissionVersion: vi.fn(),
        createSubmission: vi.fn(async () => ({ id: 'sv-pending' })),
        createDraftOnSubmission: vi.fn(),
        createDraft,
        reopenDraft: vi.fn(),
      },
      'wv-1',
      'public-site',
    );

    expect(result).toMatchObject({ success: true, submissionVersionId: 'sv-pending' });
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('opens a draft on an existing submission when the latest work version is not submitted', async () => {
    const createDraftOnSubmission = vi.fn(async () => ({ id: 'sv-draft-new' }));
    const result = await submitWorkVersionToSite(
      {
        canFinishDraft: true,
        form: article,
        findExistingSubmission: async () => ({
          id: 'submission-1',
          versions: [{ id: 'sv-old', work_version_id: 'wv-1', status: 'PENDING' }],
        }),
      },
      {
        createSubmissionVersion: vi.fn(),
        createSubmission: vi.fn(),
        createDraftOnSubmission,
        createDraft: vi.fn(),
        reopenDraft: vi.fn(),
      },
      'wv-2',
      'public-site',
    );

    expect(result).toEqual({
      success: true,
      intent: 'submit-to-site',
      siteName: 'public-site',
      submissionVersionId: 'sv-draft-new',
    });
    expect(createDraftOnSubmission).toHaveBeenCalledWith('submission-1', article);
  });

  it('adds a pending version to an existing submission when no extension provides a form', async () => {
    const createSubmissionVersion = vi.fn(async () => ({ id: 'sv-pending' }));
    const createDraftOnSubmission = vi.fn();
    const result = await submitWorkVersionToSite(
      {
        canFinishDraft: false,
        form: undefined,
        findExistingSubmission: async () => ({
          id: 'submission-1',
          versions: [{ id: 'sv-old', work_version_id: 'wv-1', status: 'PENDING' }],
        }),
      },
      {
        createSubmissionVersion,
        createSubmission: vi.fn(),
        createDraftOnSubmission,
        createDraft: vi.fn(),
        reopenDraft: vi.fn(),
      },
      'wv-2',
      'public-site',
    );

    expect(result).toMatchObject({ success: true, submissionVersionId: 'sv-pending' });
    expect(createSubmissionVersion).toHaveBeenCalledWith('submission-1');
    expect(createDraftOnSubmission).not.toHaveBeenCalled();
  });

  it('opens a stamped draft beside an old unstamped draft for the work version', async () => {
    const createDraftOnSubmission = vi.fn(async () => ({ id: 'sv-stamped' }));
    const result = await submitWorkVersionToSite(
      {
        canFinishDraft: true,
        form: article,
        findExistingSubmission: async () => ({
          id: 'submission-1',
          versions: [{ id: 'sv-draft', work_version_id: 'wv-1', status: 'DRAFT' }],
        }),
      },
      {
        createSubmissionVersion: vi.fn(),
        createSubmission: vi.fn(),
        createDraftOnSubmission,
        createDraft: vi.fn(),
        reopenDraft: vi.fn(),
      },
      'wv-1',
      'public-site',
    );

    expect(result).toMatchObject({ submissionVersionId: 'sv-stamped' });
    expect(createDraftOnSubmission).toHaveBeenCalledWith('submission-1', article);
  });

  it('refuses a draft on an existing submission for someone who cannot finish it', async () => {
    const createDraftOnSubmission = vi.fn();
    await expect(
      submitWorkVersionToSite(
        {
          canFinishDraft: false,
          form: article,
          findExistingSubmission: async () => ({
            id: 'submission-1',
            versions: [{ id: 'sv-old', work_version_id: 'wv-1', status: 'PENDING' }],
          }),
        },
        {
          createSubmissionVersion: vi.fn(),
          createSubmission: vi.fn(),
          createDraftOnSubmission,
          createDraft: vi.fn(),
          reopenDraft: vi.fn(),
        },
        'wv-2',
        'public-site',
      ),
    ).rejects.toThrow(SubmitToSiteForbiddenError);
    expect(createDraftOnSubmission).not.toHaveBeenCalled();
  });

  it('reopens the form draft on the submission, pointed at the latest work version', async () => {
    const createDraftOnSubmission = vi.fn();
    const reopenDraft = vi.fn(async ({ id }: { id: string }) => ({ id }));
    const draft = {
      id: 'sv-draft',
      work_version_id: 'wv-1',
      status: 'DRAFT',
      metadata: { form: { template: 'curvenote-article', version: 1 } },
    };
    const result = await submitWorkVersionToSite(
      {
        canFinishDraft: true,
        form: article,
        findExistingSubmission: async () => ({ id: 'submission-1', versions: [draft] }),
      },
      {
        createSubmissionVersion: vi.fn(),
        createSubmission: vi.fn(),
        createDraftOnSubmission,
        createDraft: vi.fn(),
        reopenDraft,
      },
      'wv-2',
      'public-site',
    );

    expect(result).toMatchObject({ success: true, submissionVersionId: 'sv-draft' });
    expect(reopenDraft).toHaveBeenCalledWith(draft);
    expect(createDraftOnSubmission).not.toHaveBeenCalled();
  });

  it('returns the version already submitted for the work version instead of reopening the draft', async () => {
    const reopenDraft = vi.fn(async ({ id }: { id: string }) => ({ id }));
    const result = await submitWorkVersionToSite(
      {
        canFinishDraft: true,
        form: article,
        findExistingSubmission: async () => ({
          id: 'submission-1',
          versions: [
            { id: 'sv-v3', work_version_id: 'wv-5', status: 'PENDING' },
            {
              id: 'sv-draft',
              work_version_id: 'wv-4',
              status: 'DRAFT',
              metadata: { form: { template: 'curvenote-article', version: 1 } },
            },
          ],
        }),
      },
      {
        createSubmissionVersion: vi.fn(),
        createSubmission: vi.fn(),
        createDraftOnSubmission: vi.fn(),
        createDraft: vi.fn(),
        reopenDraft,
      },
      'wv-5',
      'public-site',
    );

    expect(result).toMatchObject({ submissionVersionId: 'sv-v3', alreadySubmitted: true });
    expect(reopenDraft).not.toHaveBeenCalled();
  });

  it('refuses to open a draft for someone who cannot finish it', async () => {
    const createDraft = vi.fn();
    await expect(
      submitWorkVersionToSite(
        { canFinishDraft: false, form: article, findExistingSubmission: async () => null },
        {
          createSubmissionVersion: vi.fn(),
          createSubmission: vi.fn(),
          createDraftOnSubmission: vi.fn(),
          createDraft,
          reopenDraft: vi.fn(),
        },
        'wv-1',
        'public-site',
      ),
    ).rejects.toThrow(SubmitToSiteForbiddenError);
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('refuses to reopen a draft for someone who cannot finish it', async () => {
    const reopenDraft = vi.fn();
    await expect(
      submitWorkVersionToSite(
        {
          canFinishDraft: false,
          form: article,
          findExistingSubmission: async () => ({
            id: 'submission-1',
            versions: [
              {
                id: 'sv-draft',
                work_version_id: 'wv-1',
                status: 'DRAFT',
                metadata: { form: { template: 'curvenote-article', version: 1 } },
              },
            ],
          }),
        },
        {
          createSubmissionVersion: vi.fn(),
          createSubmission: vi.fn(),
          createDraftOnSubmission: vi.fn(),
          createDraft: vi.fn(),
          reopenDraft,
        },
        'wv-2',
        'public-site',
      ),
    ).rejects.toThrow(SubmitToSiteForbiddenError);
    expect(reopenDraft).not.toHaveBeenCalled();
  });
});
