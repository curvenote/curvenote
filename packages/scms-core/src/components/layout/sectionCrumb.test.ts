// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { sectionCrumb } from './sectionCrumb.js';

const items = [
  { name: 'dashboard', label: 'Home', path: 'dashboard' },
  { name: 'works', label: 'My Works', path: 'works' },
  { name: 'sites', label: 'My Sites', path: 'sites' },
  { name: 'test-site', label: 'Test Site Admin', path: '/sites/test-site/' },
];

describe('sectionCrumb', () => {
  test('a page under a menu item gets that item', () => {
    expect(sectionCrumb(items, '/app/works/drafts', 'Drafts')).toEqual({
      label: 'My Works',
      to: '/app/works',
    });
  });

  test('the longest matching path wins', () => {
    expect(sectionCrumb(items, '/app/sites/test-site/inbox', 'Inbox')).toEqual({
      label: 'Test Site Admin',
      to: '/app/sites/test-site',
    });
  });

  test('only whole path segments match', () => {
    expect(sectionCrumb(items, '/app/worksheets', 'Worksheets')).toEqual({
      label: 'Home',
      to: '/app/dashboard',
    });
  });

  test('a page under no menu item gets the dashboard', () => {
    expect(sectionCrumb(items, '/app/content/format-preprint', 'Format')).toEqual({
      label: 'Home',
      to: '/app/dashboard',
    });
  });

  test("none on a menu item's own page", () => {
    expect(sectionCrumb(items, '/app/works/', 'Works')).toBeUndefined();
    expect(sectionCrumb(items, '/app/dashboard', 'Dashboard')).toBeUndefined();
  });

  test('none when it would repeat the title', () => {
    expect(sectionCrumb(items, '/app/works/new', 'My Works')).toBeUndefined();
  });

  test('none without a dashboard to fall back on', () => {
    expect(sectionCrumb(items.slice(1), '/app/content/x', 'X')).toBeUndefined();
  });
});
