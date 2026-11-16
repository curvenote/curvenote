/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { buildSubmissionMenu, replacesSiteMenu, REPLACES_SITE_MENU } from './menu.js';

describe('buildSubmissionMenu', () => {
  const base = '/app/sites/test-site/submissions/sub-1';

  it('lists the overview and versions for readers', () => {
    const [section] = buildSubmissionMenu(base, { canEdit: false });
    expect(section.menus.map((m) => [m.label, m.url])).toEqual([
      ['Overview', base],
      ['Versions', `${base}/versions`],
    ]);
    expect(section.menus[0].end).toBe(true);
  });

  it('adds SEO for editors', () => {
    const [section] = buildSubmissionMenu(base, { canEdit: true });
    expect(section.menus.at(-1)).toMatchObject({ label: 'SEO', url: `${base}/seo` });
  });
});

describe('replacesSiteMenu', () => {
  it('finds a route that draws its own menu', () => {
    expect(replacesSiteMenu([{ handle: undefined }, { handle: REPLACES_SITE_MENU }])).toBe(true);
  });

  it('ignores other handles', () => {
    expect(replacesSiteMenu([{}, { handle: { breadcrumb: 'x' } }, { handle: null }])).toBe(false);
  });
});
