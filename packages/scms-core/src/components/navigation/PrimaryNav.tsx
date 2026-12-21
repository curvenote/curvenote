import { useMemo } from 'react';
import { Link, useLocation } from 'react-router';
import {
  DoubleSidebarHeader,
  DoubleSidebarMain,
  DoubleSidebarTitle,
} from '@curvenote/design/double-sidebar';
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarMenu,
} from '@curvenote/design/sidebar';
import { useDeploymentConfig } from '../../providers/DeploymentProvider.js';
import { cn } from '../../utils/index.js';
import { menuIconComponent } from './MenuIcon.js';
import { activeItemPath } from './activeItem.js';
import { SCMS_MENU_COOKIE } from './menuState.js';
import { UserMenu } from './UserMenu.js';
import { NavHelpItem } from './NavHelpItem.js';
import { NavMenuItem, type NavItem } from './NavItems.js';
import { useMyUser } from '../../providers/MyUserProvider.js';
import type { ClientExtension } from '../../modules/extensions/types.js';

const CURVENOTE_ICON = 'https://cdn.curvenote.com/static/site/curvenote/logo-icon-blue.svg';
const CURVENOTE_ICON_DARK = 'https://cdn.curvenote.com/static/site/curvenote/logo-icon-white.svg';

/**
 * The main menu with `branding.primaryNav: dark`: the dark blue column SCMS has had, in light
 * mode. `dark` gives what's inside it (the Beta tag, extensions' icons) their dark-mode look, and
 * the sidebar's tokens turn to the preset's blues: the column `blue-900`, hovered and active rows
 * `blue-800`, its edge `blue-950`, labels `blue-100` and white. In dark mode the column is the
 * page's own sidebar, like every other menu: the tokens go back to the page's.
 */
const DARK_PRIMARY_NAV_CLASS_NAME = cn(
  'dark',
  '[--sidebar:var(--color-blue-900)] [--sidebar-foreground:hsl(0_0%_100%)] [--sidebar-accent:var(--color-blue-800)] [--sidebar-accent-foreground:hsl(0_0%_100%)] [--sidebar-border:var(--color-blue-950)]',
  '[--foreground:hsl(0_0%_100%)] [--muted:hsl(205_65%_21%)] [--muted-foreground:hsl(202_72%_90%)] [--border:var(--color-blue-950)]',
  '[html.dark_&]:[--sidebar:inherit] [html.dark_&]:[--sidebar-foreground:inherit] [html.dark_&]:[--sidebar-accent:inherit] [html.dark_&]:[--sidebar-accent-foreground:inherit] [html.dark_&]:[--sidebar-border:inherit]',
  '[html.dark_&]:[--foreground:inherit] [html.dark_&]:[--muted:inherit] [html.dark_&]:[--muted-foreground:inherit] [html.dark_&]:[--border:inherit]',
);

/**
 * The app's main menu: the deployment's logo and title, its navigation items, help and the
 * signed-in user. It collapses to a rail of icons, as the menu beside it does. Inside an
 * {@link AppFrame}.
 */
export function PrimaryNav({
  extensions,
  defaultOpen,
}: {
  extensions?: ClientExtension[];
  /** Open or collapsed on the first paint, as the reader last left it. */
  defaultOpen?: boolean;
}) {
  const { navigation, branding } = useDeploymentConfig();
  const user = useMyUser();

  const dark = branding?.primaryNav === 'dark';
  const icon = branding?.icon ?? branding?.logo;
  const iconDark = branding?.iconDark ?? branding?.logoDark ?? icon;
  const logo = useMemo(() => {
    // On the dark column the icon is drawn as is: deployments that ask for it made theirs for it.
    if (dark) {
      return <img src={icon ?? CURVENOTE_ICON_DARK} alt="" className="size-5 object-contain" />;
    }
    const light = icon ?? CURVENOTE_ICON;
    const darkSrc = icon ? (iconDark ?? icon) : CURVENOTE_ICON_DARK;
    return (
      <>
        <img src={light} alt="" className="size-5 object-contain dark:hidden" />
        <img src={darkSrc} alt="" className="hidden size-5 object-contain dark:block" />
      </>
    );
  }, [dark, icon, iconDark]);

  const { pathname } = useLocation();
  const items: NavItem[] = navigation.items.map((item) => {
    const path = item.path.replace(/^\/+|\/+$/g, '');
    const Icon = item.icon.match(/^https?:\/\//)
      ? function ImageIcon({ className }: { className?: string }) {
          return <img src={item.icon} alt="" className={cn(className, 'object-contain')} />;
        }
      : menuIconComponent(item.icon, extensions);
    return {
      id: item.name,
      label: item.label,
      icon: Icon,
      to: `/app/${path}`,
      end: item.end,
      isBeta: item.beta,
    };
  });
  // One item lit at a time: the one the page is most specifically under.
  const activeTo = activeItemPath(items, pathname);
  for (const item of items) {
    item.active = item.to === activeTo;
  }

  // The help item is on unless it says otherwise, for everyone or for the scopes it names.
  const helpItem = navigation.helpItem;
  const showHelpItem =
    helpItem &&
    helpItem.enabled !== false &&
    (!helpItem.scopes ||
      (user?.scopes && helpItem.scopes.every((scope) => user.scopes?.includes(scope))));
  const title = branding?.title ?? 'Curvenote';

  return (
    <DoubleSidebarMain
      defaultOpen={defaultOpen}
      cookieName={SCMS_MENU_COOKIE}
      // Ctrl or Cmd+B is bold in the SCMS's editors and fields.
      keyboardShortcut={false}
      className={cn(dark && DARK_PRIMARY_NAV_CLASS_NAME)}
    >
      <DoubleSidebarHeader icon={logo}>
        <DoubleSidebarTitle>
          <Link to="/app" title={title} className="text-sidebar-foreground no-underline">
            {title}
          </Link>
        </DoubleSidebarTitle>
      </DoubleSidebarHeader>
      <nav aria-label={title} className="flex flex-col flex-1 min-h-0">
        <SidebarContent>
          <SidebarGroup>
            <SidebarMenu>
              {items.map((item) => (
                <NavMenuItem key={item.id} item={item} />
              ))}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
      </nav>
      <SidebarFooter>
        <SidebarMenu>
          {showHelpItem && helpItem && <NavHelpItem helpItem={helpItem} extensions={extensions} />}
          <UserMenu />
        </SidebarMenu>
      </SidebarFooter>
    </DoubleSidebarMain>
  );
}
