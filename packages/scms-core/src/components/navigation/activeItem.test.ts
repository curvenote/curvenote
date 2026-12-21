// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { activeItemPath, isUnder } from './activeItem.js';

const items = [
  { to: '/app/dashboard' },
  { to: '/app/works' },
  { to: '/app/sites' },
  { to: '/app/sites/test-site' },
  { to: '/app/editor', end: true },
];

describe('activeItemPath', () => {
  test("an item's own page", () => {
    expect(activeItemPath(items, '/app/sites/')).toBe('/app/sites');
  });

  test('a page under an item', () => {
    expect(activeItemPath(items, '/app/sites/curve-space/submissions')).toBe('/app/sites');
  });

  test('the longest matching path wins', () => {
    expect(activeItemPath(items, '/app/sites/test-site/inbox')).toBe('/app/sites/test-site');
  });

  test('only whole path segments match', () => {
    expect(activeItemPath(items, '/app/worksheets')).toBeUndefined();
  });

  test('an item with `end` is active only on its own page', () => {
    expect(activeItemPath(items, '/app/editor')).toBe('/app/editor');
    expect(activeItemPath(items, '/app/editor/abc')).toBeUndefined();
  });

  test('none under no item', () => {
    expect(activeItemPath(items, '/app/content/format-preprint')).toBeUndefined();
  });
});

describe('isUnder', () => {
  test('at the path or under it', () => {
    expect(isUnder('/app/works', '/app/works')).toBe(true);
    expect(isUnder('/app/works', '/app/works/w1/details')).toBe(true);
  });

  test('trailing slashes on either side do not matter', () => {
    expect(isUnder('/app/works/', '/app/works')).toBe(true);
    expect(isUnder('/app/works', '/app/works/')).toBe(true);
    expect(isUnder('/app/works', '/app/works/w1/')).toBe(true);
  });

  test('only whole path segments match', () => {
    expect(isUnder('/app/works', '/app/works-drafts')).toBe(false);
  });

  test('with `end`, only at the path', () => {
    expect(isUnder('/app/works', '/app/works/', true)).toBe(true);
    expect(isUnder('/app/works', '/app/works/w1', true)).toBe(false);
  });
});
