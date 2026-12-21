import type { ReactNode } from 'react';
import { Link, useLocation, type Location } from 'react-router';
import {
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from '@curvenote/design/sidebar';
import { cn } from '../../utils/cn.js';
import { useCollapsed } from './useCollapsed.js';
import { isUnder } from './activeItem.js';
import type { MenuIconComponent } from './MenuIcon.js';

/** An item in one of the side menus. */
export type NavItem = {
  id: string;
  label: string;
  icon: MenuIconComponent;
  to: string;
  /** Active only on exactly this page, not the pages below it. */
  end?: boolean;
  /** Decide active yourself, when the address alone can't (a view in the query, say). */
  active?: boolean;
  /** After the label: a status, say. */
  badge?: ReactNode;
  /** A "Beta" tag after the label. */
  isBeta?: boolean;
  /** Items under this one. Shown while this or one of them is active, or `open`. */
  children?: NavItem[];
  open?: boolean;
};

/** Is this item the page you're on? Links to another site or to part of a page (`#…`) never are. */
export function isActive(
  item: { to?: string; end?: boolean; active?: boolean },
  location: Pick<Location, 'pathname' | 'search'>,
): boolean {
  if (item.active !== undefined) {
    return item.active;
  }
  if (!item.to) {
    return false;
  }
  const url = new URL(item.to, 'http://x');
  if (url.origin !== 'http://x' || url.hash) {
    return false;
  }
  if (!isUnder(url.pathname, location.pathname, item.end)) {
    return false;
  }
  const want = url.searchParams;
  const have = new URLSearchParams(location.search);
  return [...want.keys()].every((k) => have.get(k) === want.get(k));
}

function within(item: NavItem, location: Location): boolean {
  return isActive(item, location) || !!item.children?.some((c) => within(c, location));
}

/** One item of a side menu, with its sub-items under it while they show. */
export function NavMenuItem({ item }: { item: NavItem }) {
  const location = useLocation();
  const { label, icon: Icon, to, badge, isBeta, children } = item;
  const active = isActive(item, location);
  const tag = isBeta ? 'Beta' : badge;
  const hasTag = tag != null && tag !== false;
  const collapsed = useCollapsed();
  const showChildren =
    !!children?.length && (item.open || active || children.some((c) => within(c, location)));
  const row = (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={active}
        tooltip={label}
        // The badge sits over the row's end: the label stops short of it.
        className={cn(hasTag && 'pr-14')}
      >
        <Link to={to} aria-current={active ? 'page' : undefined}>
          <Icon className="size-4 shrink-0 object-contain" />
          <span>{label}</span>
        </Link>
      </SidebarMenuButton>
      {hasTag && <SidebarMenuBadge>{tag}</SidebarMenuBadge>}
      {showChildren && !collapsed && (
        <SidebarMenuSub>
          {children!.map((child) => (
            <NavMenuSubItem key={child.id} item={child} location={location} />
          ))}
        </SidebarMenuSub>
      )}
    </SidebarMenuItem>
  );
  if (!showChildren || !collapsed) {
    return row;
  }
  return (
    <>
      {row}
      {children!.map((child) => (
        <NavMenuItem key={child.id} item={child} />
      ))}
    </>
  );
}

function NavMenuSubItem({ item, location }: { item: NavItem; location: Location }) {
  const { label, icon: Icon, to, badge } = item;
  const active = isActive(item, location);
  return (
    <SidebarMenuSubItem>
      <SidebarMenuSubButton asChild isActive={active}>
        <Link to={to} aria-current={active ? 'page' : undefined} title={label}>
          <Icon className="size-4 shrink-0 object-contain" />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {badge != null && badge !== false && <span className="shrink-0">{badge}</span>}
        </Link>
      </SidebarMenuSubButton>
    </SidebarMenuSubItem>
  );
}
