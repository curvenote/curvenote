// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { scopes } from '@curvenote/scms-core';
import {
  SUBMISSION_DETAIL_FORM_ACTIONS,
  SUBMISSION_DETAIL_FIELDS,
  emptyDetailValue,
  getEditableFields,
  getStatusBanners,
  getVisibleDetailFields,
  registerDoiDialogDetails,
  revalidatesAfterFailure,
  versionCountLabel,
} from './SubmissionDetails.utils.js';

describe('versionCountLabel', () => {
  it('uses singular form for one version', () => {
    expect(versionCountLabel(1)).toBe('1 version');
  });

  it('uses plural form for multiple versions', () => {
    expect(versionCountLabel(2)).toBe('2 versions');
    expect(versionCountLabel(5)).toBe('5 versions');
  });
});

describe('emptyDetailValue', () => {
  it('returns the standard empty placeholder', () => {
    expect(emptyDetailValue()).toBe('Not assigned');
  });
});

describe('getVisibleDetailFields', () => {
  it('lists the submission detail fields without mystProjectKey', () => {
    expect(getVisibleDetailFields()).toEqual([
      'publicationDate',
      'collection',
      'kind',
      'slug',
      'doi',
    ]);
    expect(getVisibleDetailFields()).not.toContain('mystProjectKey');
  });
});

describe('getEditableFields', () => {
  it('returns no editable fields when updates are not allowed', () => {
    expect(getEditableFields(false)).toEqual([]);
  });

  it('returns editable fields when updates are allowed', () => {
    expect(getEditableFields(true)).toEqual(['publicationDate', 'collection', 'kind', 'slug']);
    expect(getEditableFields(true)).not.toContain('doi');
    expect(getEditableFields(true)).not.toContain('mystProjectKey');
  });
});

describe('SUBMISSION_DETAIL_FORM_ACTIONS', () => {
  it('preserves the edit action contract', () => {
    expect(SUBMISSION_DETAIL_FORM_ACTIONS).toEqual({
      setDatePublished: 'set-date-published',
      setCollection: 'set-collection',
      setKind: 'set-kind',
      slugAdd: 'slug-add',
      slugRemove: 'slug-remove',
      slugSetPrimary: 'slug-set-primary',
      tagAssign: 'tag-assign',
      tagRemove: 'tag-remove',
      registerDoi: 'register-doi',
    });
  });
});

describe('revalidatesAfterFailure', () => {
  it('reloads the page after a tag change or Register DOI, even when the action refuses', () => {
    expect(revalidatesAfterFailure(SUBMISSION_DETAIL_FORM_ACTIONS.tagAssign)).toBe(true);
    expect(revalidatesAfterFailure(SUBMISSION_DETAIL_FORM_ACTIONS.tagRemove)).toBe(true);
    expect(revalidatesAfterFailure(SUBMISSION_DETAIL_FORM_ACTIONS.registerDoi)).toBe(true);
  });

  it("leaves other actions to React Router's default", () => {
    expect(revalidatesAfterFailure(SUBMISSION_DETAIL_FORM_ACTIONS.setKind)).toBe(false);
    expect(revalidatesAfterFailure(null)).toBe(false);
  });
});

describe('SUBMISSION_DETAIL_FIELDS', () => {
  it('exposes field keys used by the detail card', () => {
    expect(SUBMISSION_DETAIL_FIELDS.publicationDate).toBe('publicationDate');
    expect(SUBMISSION_DETAIL_FIELDS.doi).toBe('doi');
    expect(SUBMISSION_DETAIL_FIELDS).not.toHaveProperty('mystProjectKey');
  });
});

describe('getStatusBanners', () => {
  const baseUrl = 'https://example.com';
  const signature = 'sig-123';
  const activeVersion = {
    id: 'version-active',
    date_created: '2022-05-20T14:00:00.000Z',
    status: 'IN_REVIEW',
  };
  const publishedVersion = {
    id: 'version-published',
    date_created: '2022-05-11T01:00:00.000Z',
    site_work: { id: 'work-published' },
  };

  it('returns only a published banner when the active version is published', () => {
    const result = getStatusBanners({
      baseUrl,
      signature,
      activeVersion: { ...activeVersion, status: 'PUBLISHED' },
      activeStatusLabel: 'PUBLISHED',
      hasActiveNotPublished: false,
      publishedVersion,
      submissionSlug: 'nn00000',
    });

    expect(result).toEqual([
      {
        kind: 'published',
        dateCreated: '2022-05-11T01:00:00.000Z',
        href: 'https://example.com/articles/nn00000',
      },
    ]);
  });

  it('returns only a preview banner when the active version is not published', () => {
    const result = getStatusBanners({
      baseUrl,
      signature,
      activeVersion,
      activeStatusLabel: 'In Review',
      hasActiveNotPublished: true,
      publishedVersion: undefined,
      submissionSlug: undefined,
    });

    expect(result).toEqual([
      {
        kind: 'preview',
        dateCreated: '2022-05-20T14:00:00.000Z',
        status: 'IN_REVIEW',
        statusLabel: 'In Review',
        href: 'https://example.com/previews/version-active?preview=sig-123',
      },
    ]);
  });

  it('returns published then preview when both states apply', () => {
    const result = getStatusBanners({
      baseUrl,
      signature,
      activeVersion,
      activeStatusLabel: 'In Review',
      hasActiveNotPublished: true,
      publishedVersion,
      submissionSlug: 'nn00000',
    });

    expect(result).toEqual([
      {
        kind: 'published',
        dateCreated: '2022-05-11T01:00:00.000Z',
        href: 'https://example.com/articles/nn00000',
      },
      {
        kind: 'preview',
        dateCreated: '2022-05-20T14:00:00.000Z',
        status: 'IN_REVIEW',
        statusLabel: 'In Review',
        href: 'https://example.com/previews/version-active?preview=sig-123',
      },
    ]);
  });

  it('falls back to the published work id when no slug is set', () => {
    const result = getStatusBanners({
      baseUrl,
      signature,
      activeVersion: { ...activeVersion, status: 'PUBLISHED' },
      activeStatusLabel: 'PUBLISHED',
      hasActiveNotPublished: false,
      publishedVersion,
      submissionSlug: undefined,
    });

    expect(result[0]).toMatchObject({
      kind: 'published',
      href: 'https://example.com/articles/work-published',
    });
  });
});

describe('registerDoiDialogDetails', () => {
  const details = {
    baseUrl: 'https://opennotes.example',
    site: { name: 'opennotes', title: 'OpenNotes Journal' },
    submission: { id: 'sub-1', published_version_id: 'v1', active_version_id: 'v2' } as {
      id: string;
      slug?: string;
      published_version_id?: string;
      active_version_id?: string;
    },
    submissionVersions: [
      { id: 'v2', site_work: { id: 'work-2' } },
      { id: 'v1', site_work: { id: 'work-1' } },
    ],
    userScopes: [] as string[],
  };
  const admin = [`${scopes.site.doi.configure}:opennotes`, scopes.app.sites.doi.feature];

  it('points the DOI at the published work, and names the Site', () => {
    expect(registerDoiDialogDetails(details)).toEqual({
      resolvesTo: 'https://opennotes.example/articles/work-1',
      siteTitle: 'OpenNotes Journal',
      setupUrl: undefined,
    });
  });

  it('points the DOI at the slug when the submission has one', () => {
    const submission = { ...details.submission, slug: 'short-post' };
    expect(registerDoiDialogDetails({ ...details, submission }).resolvesTo).toBe(
      'https://opennotes.example/articles/short-post',
    );
  });

  it('falls back to the active work before anything is published', () => {
    const submission = { ...details.submission, published_version_id: undefined };
    expect(registerDoiDialogDetails({ ...details, submission }).resolvesTo).toBe(
      'https://opennotes.example/articles/work-2',
    );
  });

  it('names the Site by its name when it has no title', () => {
    const site = { name: 'opennotes', title: '' };
    expect(registerDoiDialogDetails({ ...details, site }).siteTitle).toBe('opennotes');
  });

  it('links DOI Registration, carrying the submission, for someone who can configure it', () => {
    expect(registerDoiDialogDetails({ ...details, userScopes: admin }).setupUrl).toBe(
      '/app/sites/opennotes/doi?submission=sub-1',
    );
  });

  // clientHasScope, so an admin is linked through the bypass only while the server
  // reports admin_bypass; system:admin in the list alone is not enough
  it('links an admin in bypass mode (adminBypass), and not for system:admin alone', () => {
    expect(
      registerDoiDialogDetails({ ...details, userScopes: [scopes.system.admin], adminBypass: true })
        .setupUrl,
    ).toBe('/app/sites/opennotes/doi?submission=sub-1');
    expect(
      registerDoiDialogDetails({ ...details, userScopes: [scopes.system.admin] }).setupUrl,
    ).toBeUndefined();
    expect(
      registerDoiDialogDetails({ ...details, userScopes: admin, adminBypass: false }).setupUrl,
    ).toBe('/app/sites/opennotes/doi?submission=sub-1');
  });

  it('links nothing without the DOI feature flag', () => {
    const userScopes = [`${scopes.site.doi.configure}:opennotes`];
    expect(registerDoiDialogDetails({ ...details, userScopes }).setupUrl).toBeUndefined();
  });
});
