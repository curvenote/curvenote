/**
 * Which of the main menu's items is the page you're on: of those whose path the address is at or
 * under (exactly at, for one with `end`), the longest. So a page under PMC Admin
 * (`/app/sites/pmc/…`) lights PMC Admin alone, not My Sites (`/app/sites`) too.
 */
export function activeItemPath(
  items: { to: string; end?: boolean }[],
  pathname: string,
): string | undefined {
  return items
    .filter(({ to, end }) => isUnder(to, pathname, end))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to;
}

/** Is the address at the path or, unless `end`, under it? Trailing slashes don't matter. */
export function isUnder(to: string, pathname: string, end?: boolean): boolean {
  const here = pathname.replace(/\/+$/, '');
  const path = to.replace(/\/+$/, '');
  if (end) {
    return here === path;
  }
  return here === path || here.startsWith(`${path}/`);
}
