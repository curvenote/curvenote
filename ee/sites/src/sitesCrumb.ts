import { useDeploymentConfig, useMenuCrumb } from '@curvenote/scms-core';

/** The breadcrumb for the list of sites, named as the deployment's main menu names it. */
export function useSitesCrumb() {
  return useMenuCrumb('sites', { label: 'Sites', href: '/app/sites' });
}

/**
 * Breadcrumbs for a page of a site: the sites menu item, the site, then `page`. A site with a
 * main-menu item of its own (PMC Admin, say) starts from that item instead.
 */
export function useSiteCrumbs(site: { name: string; title?: string } | undefined, page: string) {
  const sites = useSitesCrumb();
  const { navigation } = useDeploymentConfig();
  const current = { label: page, isCurrentPage: true };
  if (!site) return [sites, current];
  const href = `/app/sites/${site.name}`;
  const own = navigation.items.find(
    (item) => `/app/${item.path.replace(/^\/+|\/+$/g, '')}` === href,
  );
  if (own) return [{ label: own.label, href }, current];
  return [sites, { label: site.title || site.name, href }, current];
}
