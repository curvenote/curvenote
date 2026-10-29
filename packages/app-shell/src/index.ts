/**
 * An app's frame, in the manner of the Google Cloud console: menus down the side that fold
 * to icons and nest, one per level (the main menu, then the place you're in), and the page
 * beside them in a scroll area under a sticky bar of breadcrumbs and title, over a thin
 * footer; and, optionally, a bar across the top with an org switcher and a profile menu.
 */
export { AppShell } from './app-shell.js';
export {
  SideNav,
  SideNavGroup,
  floatShift,
  isActive,
  useSideNav,
  useShowTips,
  type SideNavItem,
  type SideNavSection,
  type SideNavProps,
  type NavIcon,
} from './side-nav.js';
export {
  SiteHeader,
  WorkHeader,
  type SiteHeaderProps,
  type WorkHeaderProps,
  type SubmittedTo,
} from './nav-header.js';
export { GettingStarted, type GettingStartedProps } from './getting-started.js';
export { PageFrame, PageBar, PageFooter } from './page-frame.js';
export {
  TopBar,
  TopBarAction,
  OrgSwitcher,
  ProfileMenu,
  type OrgOption,
  type OrgSwitcherProps,
  type ProfileMenuItem,
  type ProfileMenuProps,
} from './top-bar.js';
export { Crumbs, type Crumb } from './crumbs.js';
export { ScrollArea } from './scroll-area.js';
export {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
  BreadcrumbEllipsis,
} from './breadcrumb.js';
