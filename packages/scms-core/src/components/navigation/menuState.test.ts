// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { menuStateFromCookies } from './menuState.js';

describe('menuStateFromCookies', () => {
  it("reads each menu's open state from its own cookie", () => {
    expect(menuStateFromCookies('a=1; scms_menu_state=false; scms_submenu_state=true')).toEqual({
      main: false,
      sub: true,
    });
  });

  it('leaves a menu without a cookie, or with a value it does not know, undecided', () => {
    expect(menuStateFromCookies(null)).toEqual({ main: undefined, sub: undefined });
    expect(menuStateFromCookies('scms_menu_state=maybe')).toEqual({
      main: undefined,
      sub: undefined,
    });
  });
});
