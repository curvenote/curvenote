/**
 * Which of the main menu's items is the page you're on: of those whose path the address is at or
 * under (exactly at, for one with `end`), the longest. So a page under PMC Admin
 * (`/app/sites/pmc/…`) lights PMC Admin alone, not My Sites (`/app/sites`) too.
 */
export function activeItemPath(
  items: { to: string; end?: boolean }[],
  pathname: string,
): string | undefined {
  const here = pathname.replace(/\/+$/, '');
  return items
    .filter(({ to, end }) => here === to || (!end && here.startsWith(`${to}/`)))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to;
}
