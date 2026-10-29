import { useDeploymentConfig } from '../../providers/DeploymentProvider.js';

/**
 * A breadcrumb for one of the main menu's items, named as the deployment's menu names it
 * (`My Works`, say), with `fallback` for a deployment whose menu doesn't have it.
 */
export function useMenuCrumb(name: string, fallback: { label: string; href: string }) {
  const { navigation } = useDeploymentConfig();
  const item = navigation.items.find((i) => i.name === name);
  if (!item) return fallback;
  return { label: item.label, href: `/app/${item.path.replace(/^\/+|\/+$/g, '')}` };
}
