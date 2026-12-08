import type { ReactNode } from 'react';
import {
  SideNav,
  SiteHeader,
  useSideNav,
  type NavIcon,
  type SideNavItem,
  type SideNavSection,
} from '@curvenote/app-shell';
import { LayoutList } from 'lucide-react';
import { resolvePath, useResolvedPath } from 'react-router';
import { cn } from '../../utils/cn.js';
import { SiteLogo } from '../SiteLogo.js';
import { Badge } from '../ui/badge.js';
import { menuIconComponent } from './MenuIcon.js';
import { NAV_ACCENT, NAV_CLASS_NAME } from './PrimaryNav.js';
import type { MenuContents, MenuSubItem, ServerSideMenuContents } from './types.js';
import type { ClientExtension } from '../../modules/index.js';

type Menu = (ServerSideMenuContents | MenuContents)[number]['menus'][number];

/**
 * The menu beside the main one, for the work, site, settings or section you're in: its title
 * (or a site's logo and name, or a details card such as a work's) and its sections of items.
 * It folds to a rail of icons, as the main menu does.
 */
export function SecondaryNav({
  contents,
  header: headerProp,
  detailsCard,
  branding,
  title,
  subtitle,
  icon,
  to,
  back,
  extensions,
}: {
  contents: ServerSideMenuContents | MenuContents;
  /**
   * Under the title, folded or not: an app shell header such as `WorkHeader` or `SiteHeader`,
   * which fit the rail of icons themselves. Takes the place of `branding` and `detailsCard`.
   */
  header?: React.ReactNode;
  /** Under the title: what the menu is about. Shown only while the menu is open. */
  detailsCard?: React.ReactNode;
  branding?: { logo?: string; logo_dark?: string; url?: string; badge?: React.ReactNode };
  title?: string;
  subtitle?: string;
  /** The menu's icon, by name (as items' are): `site`, `settings`, `platform`, …, or its own node. */
  icon?: ReactNode;
  /** Where the title goes, such as a submission's overview. */
  to?: string;
  /**
   * The page this menu is nested under, as a heading with a back arrow above its items: a
   * submission's menu takes the site's place and goes back to "All Submissions".
   */
  back?: { label: string; url: string };
  extensions?: ClientExtension[];
}) {
  // Relative menu links (`submissions`) are under the route the menu is drawn in, as a
  // `NavLink` there would take them, so the link and its highlight agree.
  const base = useResolvedPath('.').pathname;
  const sections: SideNavSection[] = contents.map(({ sectionName, menus }, index) => ({
    id: sectionName ?? `section-${index}`,
    label: sectionName,
    items: menus.map((menu) => toItem(menu, base, extensions)),
  }));
  if (back) {
    sections.unshift({ id: 'back', label: back.label, to: absolute(back.url, base), items: [] });
  }

  // Branding without a site to link to is the menu's own mark: its logo, or else its badge,
  // takes the title's icon (a site's menu keeps the site icon, its logo in `SiteHeader`).
  const mark = branding && !branding.url ? branding : undefined;
  const TitleIcon: NavIcon = icon
    ? iconFor(icon, undefined, extensions)
    : mark?.logo
      ? function BrandingLogo({ className }: { className?: string }) {
          return (
            <SiteLogo
              className={cn(className, 'object-contain')}
              alt=""
              logo={mark.logo}
              logo_dark={mark.logo_dark}
            />
          );
        }
      : mark?.badge
        ? iconFor(mark.badge, undefined, extensions)
        : branding
          ? menuIconComponent('site')
          : LayoutList;

  let header: ReactNode = null;
  if (headerProp) {
    header = headerProp;
  } else if (branding?.url) {
    header = (
      <>
        <SiteHeader name={title ?? ''} url={branding.url} logo={branding.logo} />
        {branding.badge && <OpenOnly className="px-3 py-2">{branding.badge}</OpenOnly>}
      </>
    );
  } else if (mark?.logo && mark.badge) {
    // The logo is the title's icon; the badge goes under the title.
    header = <OpenOnly className="px-3 pb-3 border-b border-border">{mark.badge}</OpenOnly>;
  } else if (detailsCard) {
    header = <OpenOnly className="px-3 pb-3 border-b border-border">{detailsCard}</OpenOnly>;
  } else if (subtitle) {
    header = <OpenOnly className="px-4 pb-3 text-sm text-muted-foreground">{subtitle}</OpenOnly>;
  }

  return (
    <SideNav
      title={title ?? 'Menu'}
      icon={TitleIcon}
      to={to && absolute(to, base)}
      header={header}
      sections={sections}
      storageKey="scms-submenu"
      dockAt="lg"
      level={1}
      accent={NAV_ACCENT}
      className={cn(NAV_CLASS_NAME, 'bg-background')}
    />
  );
}

/** What's in it, only while the menu is open (not folded to icons). */
function OpenOnly({ className, children }: { className?: string; children: ReactNode }) {
  const { folded } = useSideNav();
  if (folded) return null;
  return <div className={className}>{children}</div>;
}

function toItem(menu: Menu, base: string, extensions?: ClientExtension[]): SideNavItem {
  const { name, label, url, end } = menu;
  const icon = 'icon' in menu ? menu.icon : undefined;
  const subMenus = 'subMenus' in menu ? menu.subMenus : undefined;
  const active = 'active' in menu ? menu.active : undefined;
  return {
    id: name ?? url,
    label,
    icon: iconFor(icon, name, extensions),
    to: absolute(url, base),
    end,
    active,
    // Its sub-items (the sites a work went to, say) are shown, unless the menu says otherwise:
    // then only while it or one of them is the page.
    open: ('open' in menu ? menu.open : undefined) ?? !!subMenus?.length,
    children: subMenus?.map(toSubItem),
  };
}

/** A menu's icon: its own node, or the one named by its `icon` or its `name`. */
function iconFor(icon: ReactNode, name: string | undefined, extensions?: ClientExtension[]) {
  if (icon && typeof icon !== 'string') {
    return function NodeIcon({ className }: { className?: string }) {
      return (
        <span className={cn('inline-flex shrink-0 [&_img]:size-full [&_svg]:size-full', className)}>
          {icon}
        </span>
      );
    };
  }
  return menuIconComponent((icon as string | undefined) ?? name ?? '', extensions);
}

function subItemBadge(badge: string | undefined) {
  if (!badge) {
    return undefined;
  }
  return (
    <Badge variant="warning" size="xs">
      {badge}
    </Badge>
  );
}

function toSubItem({ label, url, logo, siteName, badge }: MenuSubItem): SideNavItem {
  return {
    id: url,
    label,
    to: url,
    badge: subItemBadge(badge),
    icon: function SiteMark({ className }: { className?: string }) {
      if (logo) return <img src={logo} alt="" className={cn(className, 'object-contain')} />;
      return (
        <span
          aria-hidden
          className={cn(
            className,
            'flex justify-center items-center text-[10px] font-semibold uppercase',
          )}
        >
          {(siteName ?? label).slice(0, 1)}
        </span>
      );
    },
  };
}

/** A menu link as an address from the root: a relative one resolved against `base`. */
function absolute(url: string, base: string) {
  if (url.startsWith('/') || /^[a-z]+:/i.test(url)) return url;
  const { pathname, search, hash } = resolvePath(url, base);
  return `${pathname}${search}${hash}`;
}
