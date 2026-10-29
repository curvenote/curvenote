import { useMemo } from 'react';
import { useLocation } from 'react-router';
import { SideNav, type SideNavItem } from '@curvenote/app-shell';
import { useDeploymentConfig } from '../../providers/DeploymentProvider.js';
import { cn } from '../../utils/index.js';
import { menuIconComponent } from './MenuIcon.js';
import { activeItemPath } from './activeItem.js';
import { UserMenu } from './UserMenu.js';
import { NavHelpItem } from './NavHelpItem.js';
import { useMyUser } from '../../providers/MyUserProvider.js';
import type { ClientExtension } from '../../modules/extensions/types.js';

const CURVENOTE_ICON = 'https://cdn.curvenote.com/static/site/curvenote/logo-icon-blue.svg';
const CURVENOTE_ICON_DARK = 'https://cdn.curvenote.com/static/site/curvenote/logo-icon-white.svg';

/** The color of the bar beside the active item, in every light menu: the theme's primary. */
export const NAV_ACCENT = 'hsl(var(--primary))';

/** Menus stay put while the window scrolls the page. */
export const NAV_CLASS_NAME = 'sticky top-0 h-svh';

/**
 * The main menu with `branding.primaryNav: dark`: the dark blue column SCMS used to have, in
 * light mode and dark. `dark` gives what's inside it (the Beta tag, extensions' icons) their
 * dark-mode look, and the theme's tokens turn to the preset's blues inside it, since the menu's
 * rows, borders and text are drawn from them: rows `blue-800`, the edge `blue-950`, labels
 * `blue-100` and white. In dark mode the column is the page's own neutral, like every other menu:
 * the tokens go back to the page's.
 */
const DARK_PRIMARY_NAV_CLASS_NAME = cn(
  'dark bg-blue-900 text-white',
  '[--foreground:0_0%_100%] [--muted:205_65%_21%] [--muted-foreground:202_72%_90%] [--border:212_59%_6%]',
  // Keyed to the page's theme, not `dark:`: the menu floating open sits in a wrapper with this class.
  '[html.dark_&]:bg-background [html.dark_&]:text-foreground',
  '[html.dark_&]:[--foreground:inherit] [html.dark_&]:[--muted:inherit] [html.dark_&]:[--muted-foreground:inherit] [html.dark_&]:[--border:inherit]',
);

/**
 * The app's main menu: the deployment's logo and title, its navigation items, help and the
 * signed-in user. It folds to a rail of icons, as the menus beside it do.
 */
export function PrimaryNav({ extensions }: { extensions?: ClientExtension[] }) {
  const { navigation, branding } = useDeploymentConfig();
  const user = useMyUser();

  const dark = branding?.primaryNav === 'dark';
  const icon = branding?.icon ?? branding?.logo;
  const iconDark = branding?.iconDark ?? branding?.logoDark ?? icon;
  const Logo = useMemo(() => {
    // On the dark column the icon is drawn as is: deployments that ask for it made theirs for it.
    if (dark) {
      const src = icon ?? CURVENOTE_ICON_DARK;
      return function BrandLogo({ className }: { className?: string }) {
        return <img src={src} alt="" className={cn(className, 'object-contain')} />;
      };
    }
    const light = icon ?? CURVENOTE_ICON;
    const darkSrc = icon ? (iconDark ?? icon) : CURVENOTE_ICON_DARK;
    return function BrandLogo({ className }: { className?: string }) {
      return (
        <>
          <img src={light} alt="" className={cn(className, 'object-contain dark:hidden')} />
          <img src={darkSrc} alt="" className={cn(className, 'hidden object-contain dark:block')} />
        </>
      );
    };
  }, [dark, icon, iconDark]);

  const { pathname } = useLocation();
  const items: SideNavItem[] = navigation.items.map((item) => {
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
  const activeTo = activeItemPath(
    items.map(({ to, end }) => ({ to: to!, end })),
    pathname,
  );
  for (const item of items) item.active = item.to === activeTo;

  // The help item is on unless it says otherwise, for everyone or for the scopes it names.
  const helpItem = navigation.helpItem;
  const showHelpItem =
    helpItem &&
    helpItem.enabled !== false &&
    (!helpItem.scopes ||
      (user?.scopes && helpItem.scopes.every((scope) => user.scopes?.includes(scope))));

  return (
    <SideNav
      title={branding?.title ?? 'Curvenote'}
      icon={Logo}
      to="/app"
      storageKey="scms-menu"
      dockAt="lg"
      accent={dark ? 'white' : NAV_ACCENT}
      className={cn(NAV_CLASS_NAME, dark && DARK_PRIMARY_NAV_CLASS_NAME)}
      sections={[{ id: 'main', items }]}
    >
      {showHelpItem && helpItem && <NavHelpItem helpItem={helpItem} extensions={extensions} />}
      <UserMenu />
    </SideNav>
  );
}
