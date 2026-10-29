import type { SimpleNavItemType } from '../../providers/DeploymentProvider.js';

/**
 * The crumb before a page's title, for a page that names no breadcrumbs of its own: the main
 * menu's item that the page sits under (the longest path that matches), or, under none of them,
 * the dashboard. None on a menu item's own page, or when it would only repeat the title.
 */
export function sectionCrumb(
  items: Pick<SimpleNavItemType, 'name' | 'label' | 'path'>[],
  pathname: string,
  title?: string,
): { label: string; to: string } | undefined {
  const sections = items.map(({ name, label, path }) => ({
    name,
    label,
    to: `/app/${path.replace(/^\/+|\/+$/g, '')}`,
  }));
  const here = pathname.replace(/\/+$/, '');
  const section =
    sections
      .filter(({ to }) => here === to || here.startsWith(`${to}/`))
      .sort((a, b) => b.to.length - a.to.length)[0] ??
    sections.find(({ name }) => name === 'dashboard');
  if (!section || section.to === here || section.label === title) return undefined;
  return { label: section.label, to: section.to };
}
