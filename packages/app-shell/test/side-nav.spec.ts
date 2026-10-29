import { describe, expect, test } from 'bun:test';
import type { Location } from 'react-router';
import { floatShift, isActive, menuLayout } from '../src/side-nav.js';

const at = (pathname: string, search = ''): Location => ({
  pathname,
  search,
  hash: '',
  state: null,
  key: 'k',
});
const item = (to: string, extra = {}) => ({
  id: 'x',
  label: 'x',
  icon: (() => null) as never,
  to,
  ...extra,
});

describe('isActive', () => {
  test('a page and the pages below it', () => {
    expect(isActive(item('/works'), at('/works'))).toBe(true);
    expect(isActive(item('/works'), at('/works/tidal/checks'))).toBe(true);
    expect(isActive(item('/works'), at('/worksheets'))).toBe(false);
  });
  test('`end`: only that page', () => {
    expect(isActive(item('/me', { end: true }), at('/me'))).toBe(true);
    expect(isActive(item('/me', { end: true }), at('/me/profile'))).toBe(false);
  });
  test('its query has to match', () => {
    expect(isActive(item('/v2?tab=correct'), at('/v2', '?tab=correct'))).toBe(true);
    expect(isActive(item('/v2?tab=correct'), at('/v2', '?tab=improve'))).toBe(false);
  });
  test('a link to part of a page never is, and `active` wins', () => {
    expect(isActive(item('/a#funding'), at('/a'))).toBe(false);
    expect(isActive(item('/a', { active: false }), at('/a'))).toBe(false);
    expect(isActive(item('/b', { active: true }), at('/a'))).toBe(true);
  });
});

describe('menuLayout', () => {
  test('where it docks: as last left, and a toggle is kept', () => {
    expect(menuLayout({ docked: true, savedFolded: false, overlay: false })).toEqual({
      folded: false,
      overlay: false,
      saves: true,
    });
    expect(menuLayout({ docked: true, savedFolded: true, overlay: false }).folded).toBe(true);
  });
  test('narrower: a rail, whatever was left', () => {
    expect(menuLayout({ docked: false, savedFolded: false, overlay: false })).toEqual({
      folded: true,
      overlay: false,
      saves: false,
    });
  });
  test('narrower and opened: over the page, and not kept', () => {
    expect(menuLayout({ docked: false, savedFolded: true, overlay: true })).toEqual({
      folded: false,
      overlay: true,
      saves: false,
    });
  });
  test('an overlay left open never shows once it docks', () => {
    expect(menuLayout({ docked: true, savedFolded: false, overlay: true }).overlay).toBe(false);
  });
});

describe('floatShift', () => {
  test('a menu moves across for each menu before it floating open', () => {
    expect(floatShift({}, 1)).toBe(0);
    expect(floatShift({ 'main-menu': 0 }, 1)).toBe(200);
    expect(floatShift({ 'main-menu': 0 }, 0)).toBe(0);
    expect(floatShift({ 'main-menu': 0, 'sub-menu': 1 }, 2)).toBe(400);
  });
});
