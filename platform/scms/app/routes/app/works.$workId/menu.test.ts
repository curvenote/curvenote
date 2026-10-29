// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { buildMenu } from './menu';
import { scopes } from '@curvenote/scms-core';

const baseUrl = '/app/works/work-1';

function makeSubmission(siteName: string, siteTitle: string, versionId: string, logo?: string) {
  return {
    site: { name: siteName, title: siteTitle, metadata: logo ? { logo } : {} },
    versions: [{ id: versionId }],
  } as Parameters<typeof buildMenu>[2][number];
}

describe('buildMenu', () => {
  it('groups site submissions under a nested Submissions item', () => {
    const menu = buildMenu(
      baseUrl,
      false,
      [
        makeSubmission('test-site', 'Test Site', 'sv-1', 'https://example.com/test-site.png'),
        makeSubmission('other-site', 'Other Site', 'sv-2'),
      ],
      [scopes.app.works.checks.feature],
      true,
    );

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
    const menu = buildMenu(baseUrl, false, [], [], true);

    expect(menu[0].menus.some((item) => item.name === 'work.submissions')).toBe(false);
  });

  it('includes the users item when the user can read work users', () => {
    const menu = buildMenu(baseUrl, false, [], [], true);

    expect(menu[0].menus.some((item) => item.name === 'work.users')).toBe(true);
  });

  it('omits the users item when the user cannot read work users', () => {
    const menu = buildMenu(baseUrl, false, [], [], false);

    expect(menu[0].menus.some((item) => item.name === 'work.users')).toBe(false);
  });

  it('skips submissions without a latest version id', () => {
    const menu = buildMenu(
      baseUrl,
      false,
      [
        {
          site: { name: 'test-site', title: 'Test Site' },
          versions: [],
        } as unknown as Parameters<typeof buildMenu>[2][number],
      ],
      [],
      true,
    );

    expect(menu[0].menus.some((item) => item.name === 'work.submissions')).toBe(false);
  });
});
