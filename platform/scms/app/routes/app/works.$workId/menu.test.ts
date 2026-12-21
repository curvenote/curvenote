// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { buildMenu, type WorkMenu } from './menu';
import { isActive, scopes } from '@curvenote/scms-core';

const baseUrl = '/app/works/work-1';

function menuFor(change: Partial<WorkMenu>) {
  return buildMenu({
    baseUrl,
    drafting: false,
    submissions: [],
    openDrafts: [],
    userScopes: [],
    canReadUsers: true,
    ...change,
  });
}

function makeSubmission(siteName: string, siteTitle: string, versionId: string, logo?: string) {
  return {
    site: { name: siteName, title: siteTitle, metadata: logo ? { logo } : {} },
    versions: [{ id: versionId }],
  } as WorkMenu['submissions'][number];
}

describe('buildMenu', () => {
  it('groups site submissions under a nested Submissions item', () => {
    const menu = menuFor({
      submissions: [
        makeSubmission('test-site', 'Test Site', 'sv-1', 'https://example.com/test-site.png'),
        makeSubmission('other-site', 'Other Site', 'sv-2'),
      ],
      userScopes: [scopes.app.works.checks.feature],
    });

    const items = menu[0].menus;
    const submissionsItem = items.find((item) => item.name === 'work.submissions');

    expect(submissionsItem).toMatchObject({
      name: 'work.submissions',
      label: 'Submissions',
      subMenus: [
        {
          label: 'Test Site',
          url: `${baseUrl}/site/test-site/submission/sv-1`,
          logo: 'https://example.com/test-site.png',
          siteName: 'test-site',
        },
        {
          label: 'Other Site',
          url: `${baseUrl}/site/other-site/submission/sv-2`,
          siteName: 'other-site',
        },
      ],
    });
    expect(
      items.filter((item) => item.name === 'test-site' || item.name === 'other-site'),
    ).toHaveLength(0);
  });

  it('omits Submissions when there are no submission versions', () => {
    const menu = menuFor({});

    expect(menu[0].menus.some((item) => item.name === 'work.submissions')).toBe(false);
  });

  it('lists Files between Work Details and Checks', () => {
    const menu = menuFor({ userScopes: [scopes.app.works.checks.feature] });

    expect(menu[0].menus.slice(0, 3).map((item) => item.name)).toEqual([
      'work.details',
      'work.files',
      'work.checks',
    ]);
    expect(menu[0].menus[1]).toMatchObject({ label: 'Files', url: `${baseUrl}/files` });
  });

  it('includes the users item when the user can read work users', () => {
    const menu = menuFor({});

    expect(menu[0].menus.some((item) => item.name === 'work.users')).toBe(true);
  });

  it('omits the users item when the user cannot read work users', () => {
    const menu = menuFor({ canReadUsers: false });

    expect(menu[0].menus.some((item) => item.name === 'work.users')).toBe(false);
  });

  it('skips submissions without a latest version id', () => {
    const menu = menuFor({
      submissions: [
        {
          site: { name: 'test-site', title: 'Test Site' },
          versions: [],
        } as unknown as WorkMenu['submissions'][number],
      ],
    });

    expect(menu[0].menus.some((item) => item.name === 'work.submissions')).toBe(false);
  });
});

const testSiteDraft = {
  submissionVersionId: 'sv_draft',
  site: {
    name: 'test-site',
    title: 'Test Site',
    metadata: { logo: 'https://example.com/test-site.png' },
  },
};

describe('buildMenu with open drafts', () => {
  it('lists an open draft under Submissions, marked as a draft and linked to its form', () => {
    const menu = menuFor({ openDrafts: [testSiteDraft] });

    expect(menu[0].menus.find((item) => item.name === 'work.submissions')).toMatchObject({
      label: 'Submissions',
      url: `${baseUrl}/site/test-site/submission/sv_draft`,
      subMenus: [
        {
          label: 'Test Site',
          url: `${baseUrl}/site/test-site/submission/sv_draft`,
          logo: 'https://example.com/test-site.png',
          siteName: 'test-site',
          badge: 'Draft',
        },
      ],
    });
  });

  it('lists a draft revision next to the submission it revises', () => {
    const submitted = makeSubmission('test-site', 'Test Site', 'sv_submitted');
    const menu = menuFor({ submissions: [submitted], openDrafts: [testSiteDraft] });

    const submissions = menu[0].menus.find((item) => item.name === 'work.submissions');
    expect(submissions?.url).toBe(`${baseUrl}/site/test-site/submission/sv_submitted`);
    expect(submissions?.subMenus?.map(({ url, badge }) => ({ url, badge }))).toEqual([
      { url: `${baseUrl}/site/test-site/submission/sv_submitted`, badge: undefined },
      { url: `${baseUrl}/site/test-site/submission/sv_draft`, badge: 'Draft' },
    ]);
  });

  it('selects the site item on the draft page of a newer version of a submitted site', () => {
    const submitted = makeSubmission('test-site', 'Test Site', 'sv_submitted');
    const menu = menuFor({ submissions: [submitted], openDrafts: [testSiteDraft] });
    const location = {
      pathname: `${baseUrl}/site/test-site/submission/sv_draft`,
      search: '',
      hash: '',
      state: null,
      key: 'k',
    };

    const items = menu[0].menus.find((item) => item.name === 'work.submissions')?.subMenus ?? [];
    const lit = items.filter((item) => isActive({ to: item.url }, location));
    expect(lit.map(({ badge }) => badge)).toEqual(['Draft']);
  });
});
