import { readSidebarCookie } from '@curvenote/design/sidebar-cookie';

/** The cookies the menus keep their open state in, read back for the first paint. */
export const SCMS_MENU_COOKIE = 'scms_menu_state';
export const SCMS_SUBMENU_COOKIE = 'scms_submenu_state';

/** Each menu's open state as the reader last left it, from the request's `Cookie` header. */
export type MenuState = { main?: boolean; sub?: boolean };

export function menuStateFromCookies(cookieHeader: string | null | undefined): MenuState {
  return {
    main: readSidebarCookie(cookieHeader, SCMS_MENU_COOKIE),
    sub: readSidebarCookie(cookieHeader, SCMS_SUBMENU_COOKIE),
  };
}
