import type { ReactNode } from 'react';
import { ChevronLeft, ChevronUp, LayoutList } from 'lucide-react';
import { Link, resolvePath, useResolvedPath } from 'react-router';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@curvenote/design/collapsible';
import {
  DoubleSidebarHeader,
  DoubleSidebarSite,
  DoubleSidebarTitle,
} from '@curvenote/design/double-sidebar';
import {
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@curvenote/design/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@curvenote/design/tooltip';
import { cn } from '../../utils/cn.js';
import { SiteLogo } from '../SiteLogo.js';
import { Badge } from '../ui/badge.js';
import { SiteHeader } from './headers.js';
import { menuIconComponent, type MenuIconComponent } from './MenuIcon.js';
import { useCollapsed } from './useCollapsed.js';
import { NavMenuItem, type NavItem } from './NavItems.js';
import { SCMS_SUBMENU_COOKIE } from './menuState.js';
import type { MenuContents, MenuSubItem, ServerSideMenuContents } from './types.js';
import type { ClientExtension } from '../../modules/index.js';

type Menu = (ServerSideMenuContents | MenuContents)[number]['menus'][number];

/** On the icon rail a group's label is its chevron alone. */
const GROUP_LABEL_CLASS_NAME = cn(
  'group-data-[collapsible=icon]:mt-0 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:opacity-100',
);

/**
 * The menu beside the main one, for the work, site, settings or section you're in: its title
 * (or a site's logo and name, or a details card such as a work's) and its sections of items.
 * It collapses to a rail of icons, as the main menu does. Inside an {@link AppFrame}.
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
   * Under the title, collapsed or not: a header such as `WorkHeader` or `SiteHeader`, which fit
   * the rail of icons themselves. Takes the place of `branding` and `detailsCard`.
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
   * The page this menu is nested under, as a link with a back arrow above its items: a
   * submission's menu takes the site's place and goes back to "All Submissions".
   */
  back?: { label: string; url: string };
  extensions?: ClientExtension[];
}) {
  // Relative menu links (`submissions`) are under the route the menu is drawn in, as a
  // `NavLink` there would take them, so the link and its highlight agree.
  const base = useResolvedPath('.').pathname;
  const sections = contents.map(({ sectionName, menus }, index) => ({
    id: sectionName ?? `section-${index}`,
    label: sectionName,
    items: menus.map((menu) => toItem(menu, base, extensions)),
  }));

  // Branding without a site to link to is the menu's own mark: its logo, or else its badge,
  // takes the title's icon (a site's menu keeps the site icon, its logo in `SiteHeader`).
  const mark = branding && !branding.url ? branding : undefined;
  const TitleIcon: MenuIconComponent = icon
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
    header = <OpenOnly className="px-3 pb-3 border-b border-sidebar-border">{mark.badge}</OpenOnly>;
  } else if (detailsCard) {
    header = (
      <OpenOnly className="px-3 pb-3 border-b border-sidebar-border">{detailsCard}</OpenOnly>
    );
  } else if (subtitle) {
    header = <OpenOnly className="px-4 pb-3 text-sm text-muted-foreground">{subtitle}</OpenOnly>;
  }

  const menuTitle = title ?? 'Menu';
  return (
    <DoubleSidebarSite cookieName={SCMS_SUBMENU_COOKIE}>
      <DoubleSidebarHeader icon={<TitleIcon className="size-5 object-contain" />}>
        <DoubleSidebarTitle title={menuTitle}>
          {to ? (
            <Link to={absolute(to, base)} className="text-sidebar-foreground no-underline">
              {menuTitle}
            </Link>
          ) : (
            menuTitle
          )}
        </DoubleSidebarTitle>
      </DoubleSidebarHeader>
      {header}
      <nav aria-label={menuTitle} className="flex flex-col flex-1 min-h-0">
        <SidebarContent>
          {back && (
            <SidebarGroup>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild tooltip={back.label}>
                    <Link to={absolute(back.url, base)}>
                      <ChevronLeft />
                      <span>{back.label}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroup>
          )}
          {sections.map((section) => (
            <NavSection key={section.id} label={section.label} items={section.items} />
          ))}
        </SidebarContent>
      </nav>
    </DoubleSidebarSite>
  );
}

/** A section of the menu: under its label, which folds it, or just its items. */
function NavSection({ label, items }: { label?: string; items: NavItem[] }) {
  const collapsed = useCollapsed();
  const menu = (
    <SidebarMenu>
      {items.map((item) => (
        <NavMenuItem key={item.id} item={item} />
      ))}
    </SidebarMenu>
  );
  if (!label) {
    return <SidebarGroup>{menu}</SidebarGroup>;
  }
  return (
    <Collapsible defaultOpen asChild className="group/collapsible">
      <SidebarGroup>
        <Tooltip>
          <TooltipTrigger asChild>
            <SidebarGroupLabel asChild className={GROUP_LABEL_CLASS_NAME}>
              <CollapsibleTrigger aria-label={label}>
                <span className="truncate group-data-[collapsible=icon]:hidden">{label}</span>
                <ChevronUp className="ms-auto transition-transform group-data-[collapsible=icon]:ms-0 group-data-[state=closed]/collapsible:rotate-180" />
              </CollapsibleTrigger>
            </SidebarGroupLabel>
          </TooltipTrigger>
          <TooltipContent side="right" hidden={!collapsed}>
            {label}
          </TooltipContent>
        </Tooltip>
        <CollapsibleContent>{menu}</CollapsibleContent>
      </SidebarGroup>
    </Collapsible>
  );
}

/** What's in it, only while the menu is open (not collapsed to icons). */
function OpenOnly({ className, children }: { className?: string; children: ReactNode }) {
  if (useCollapsed()) {
    return null;
  }
  return <div className={className}>{children}</div>;
}

function toItem(menu: Menu, base: string, extensions?: ClientExtension[]): NavItem {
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
function iconFor(
  icon: ReactNode,
  name: string | undefined,
  extensions?: ClientExtension[],
): MenuIconComponent {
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
  return <Badge variant="orange">{badge}</Badge>;
}

function toSubItem({ label, url, logo, siteName, badge }: MenuSubItem): NavItem {
  return {
    id: url,
    label,
    to: url,
    badge: subItemBadge(badge),
    icon: function SiteMark({ className }: { className?: string }) {
      if (logo) {
        return <img src={logo} alt="" className={cn(className, 'object-contain')} />;
      }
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
  if (url.startsWith('/') || /^[a-z]+:/i.test(url)) {
    return url;
  }
  const { pathname, search, hash } = resolvePath(url, base);
  return `${pathname}${search}${hash}`;
}
