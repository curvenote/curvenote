import type { MenuContents } from '@curvenote/scms-core';

/** The submission's own pages: its overview, its versions, and (for editors) its SEO. */
export function buildSubmissionMenu(baseUrl: string, opts: { canEdit: boolean }): MenuContents {
  const menus: MenuContents[number]['menus'] = [
    { name: 'submission.overview', label: 'Overview', url: baseUrl, end: true },
    { name: 'submission.versions', label: 'Versions', url: `${baseUrl}/versions` },
  ];
  if (opts.canEdit) {
    menus.push({ name: 'submission.seo', label: 'SEO', url: `${baseUrl}/seo` });
  }
  return [{ menus }];
}

/**
 * Set on a route's `handle` when it draws its own menu in the site's place, so the site's
 * layout leaves its menu out.
 */
export const REPLACES_SITE_MENU = { replacesSiteMenu: true } as const;

export function replacesSiteMenu(matches: { handle?: unknown }[]) {
  return matches.some(
    (match) =>
      typeof match.handle === 'object' &&
      match.handle !== null &&
      (match.handle as { replacesSiteMenu?: boolean }).replacesSiteMenu === true,
  );
}
