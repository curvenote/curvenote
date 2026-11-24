import type { MenuContents } from '../../components/navigation/types.js';
import type { ClientExtension, NavigationRegistration } from './types.js';
import { getExtensionConfig } from './utils.js';

let extensionRegistry: ClientExtension[] = [];

/**
 * Register extensions for navigation discovery.
 * This should be called by the app to register all extensions.
 * Extensions can then discover each other's navigation without direct imports.
 */
export function registerExtensionsForNavigation(extensions: ClientExtension[]): void {
  extensionRegistry = extensions;
}

export type RegisterExtensionNavigationOptions = {
  /**
   * Whether the user may see an item that names `scopes` (all of them). An item it refuses is
   * dropped, then any section left empty. Items without scopes are always kept; without `canSee`
   * nothing is filtered.
   */
  canSee?: (scopes: string[]) => boolean;
};

export async function registerExtensionNavigation(
  appConfig: AppConfig,
  mountPoint: string,
  baseUrl: string,
  opts: RegisterExtensionNavigationOptions = {},
) {
  const registrations: NavigationRegistration[] = [];

  for (const ext of extensionRegistry) {
    const extCfg = getExtensionConfig(appConfig, ext.id);
    if (!extCfg) continue;
    if (extCfg.navigation) {
      const items = ext.registerNavigation();
      registrations.push(...items);
    }
  }

  // Filter registrations based on current path
  let replace = false;
  const menu = registrations
    .filter((registration) => registration.attachTo === mountPoint)
    .map((reg) => {
      replace = replace || reg.replace;
      return reg.register(baseUrl);
    })
    .flat(1);

  const { canSee } = opts;
  if (!canSee) return { replace, menu };
  const visible: MenuContents = menu
    .map((section) => ({
      ...section,
      menus: section.menus.filter((item) => !item.scopes?.length || canSee(item.scopes)),
    }))
    .filter((section) => section.menus.length > 0);
  return { replace, menu: visible };
}
