import type { ReactNode } from 'react';
import { DoubleSidebar, DoubleSidebarTrigger } from '@curvenote/design/double-sidebar';
import { TooltipProvider } from '@curvenote/design/tooltip';
import { useDeploymentConfig } from '../../providers/DeploymentProvider.js';
import type { MenuState } from './menuState.js';
import { PrimaryNav } from './PrimaryNav.js';
import type { ClientExtension } from '../../modules/extensions/types.js';

/**
 * The app's frame: the main menu, then (from the routes inside) the menu of the section you're
 * in, a {@link SecondaryNav}, and the page. The menus stick to the top while the window scrolls
 * the page, and each collapses to a rail of icons. On a phone they give way to a menu that slides
 * in from the bar at the top.
 */
export function AppFrame({
  extensions,
  menuState,
  children,
}: {
  extensions: ClientExtension[];
  menuState: MenuState;
  children: ReactNode;
}) {
  const { branding } = useDeploymentConfig();
  return (
    <TooltipProvider delayDuration={300}>
      <DoubleSidebar
        data-name="app-route"
        className="relative h-auto min-h-svh"
        defaultSiteOpen={menuState.sub ?? true}
      >
        <PrimaryNav extensions={extensions} defaultOpen={menuState.main ?? true} />
        <div data-name="app-layout" className="flex flex-col flex-1 min-w-0">
          <header className="flex sticky top-0 z-30 gap-2 items-center px-2 h-12 border-b md:hidden bg-background">
            <DoubleSidebarTrigger />
            <span className="text-sm font-medium truncate">{branding?.title ?? 'Curvenote'}</span>
          </header>
          <div className="flex flex-1 min-w-0">{children}</div>
        </div>
      </DoubleSidebar>
    </TooltipProvider>
  );
}
