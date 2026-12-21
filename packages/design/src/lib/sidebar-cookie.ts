/** The cookie a sidebar keeps its open state in, unless it's given a name of its own. */
export const SIDEBAR_COOKIE_NAME = 'sidebar_state';
/** The cookie the double sidebar's site panel keeps its open state in, unless it's given one. */
export const SIDEBAR_SITE_COOKIE_NAME = 'sidebar_site_state';
const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

/**
 * A sidebar's open state from a `Cookie` header (or `document.cookie`), for its `defaultOpen`:
 * undefined when the cookie isn't there or holds something other than `true` or `false`.
 */
export function readSidebarCookie(
  cookieHeader: string | null | undefined,
  name: string = SIDEBAR_COOKIE_NAME,
): boolean | undefined {
  if (!cookieHeader) {
    return undefined;
  }
  for (const part of cookieHeader.split(';')) {
    const pair = part.trim();
    const separator = pair.indexOf('=');
    if (separator === -1) {
      continue;
    }
    const key = pair.slice(0, separator);
    const value = pair.slice(separator + 1);
    if (key !== name) {
      continue;
    }
    if (value === 'true') {
      return true;
    }
    if (value === 'false') {
      return false;
    }
    return undefined;
  }
  return undefined;
}

/** Keeps a sidebar's open state in its cookie, for the whole site, for a week. */
export function writeSidebarCookie(name: string, open: boolean) {
  document.cookie = `${name}=${open}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`;
}
