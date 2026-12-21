import * as React from 'react';
import { createPortal } from 'react-dom';
import { MenuIcon, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from './lib/utils.js';
import { useIsMobile } from './hooks/use-mobile.js';
import { Button } from './generated/ui/button.js';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from './generated/ui/sheet.js';
import { Sidebar, SidebarHeader, SidebarProvider, useSidebar } from './generated/ui/sidebar.js';
import { SIDEBAR_SITE_COOKIE_NAME, writeSidebarCookie } from './lib/sidebar-cookie.js';

/*
 * The double sidebar: the platform's
 * sidebar and, beside it, the sidebar of the site (or other thing) chosen in it. Each panel has
 * its collapse button inside it, at the end of its header, shown while the pointer is over the
 * panel or it has the keys' focus; each collapses to an icon rail, where the header's icon swaps
 * for the expand button the same way.
 * Both are built from the sidebar's own parts (SidebarContent, SidebarGroup, SidebarMenu…), so
 * an item looks and behaves the same in either.
 *
 *   <DoubleSidebar>
 *     <DoubleSidebarMain>
 *       <DoubleSidebarHeader icon={<CurvenoteMark />}>
 *         <DoubleSidebarTitle>Curvenote Platform</DoubleSidebarTitle>
 *       </DoubleSidebarHeader>
 *       <SidebarContent>…</SidebarContent>
 *       <SidebarFooter>…</SidebarFooter>
 *     </DoubleSidebarMain>
 *     <DoubleSidebarSite>…</DoubleSidebarSite>
 *     <main>…</main>
 *   </DoubleSidebar>
 *
 * The site panel's open state lives on DoubleSidebar (`siteOpen`, `onSiteOpenChange`), so the
 * app can expand it from the platform panel (choosing a site, say): `useDoubleSidebar()`.
 *
 * In a page that scrolls the window rather than a box (`className="h-auto min-h-svh"`), the
 * panels stick to the top, the window's height, as the page scrolls past them.
 *
 * On a phone (below 768px) the panels give way to a menu that slides in from the left, both
 * panels in it one under the other, open. The app puts `<DoubleSidebarTrigger />` in its top bar
 * to open it; choosing a link in it closes it.
 */

type DoubleSidebarContextProps = {
  siteOpen: boolean;
  setSiteOpen: (open: boolean) => void;
  isMobile: boolean;
  menuOpen: boolean;
  setMenuOpen: (open: boolean) => void;
  menu: HTMLElement | null;
};

const DoubleSidebarContext = React.createContext<DoubleSidebarContextProps | null>(null);

function useDoubleSidebar() {
  const context = React.useContext(DoubleSidebarContext);
  if (!context) throw new Error('useDoubleSidebar must be used within a DoubleSidebar.');
  return context;
}

/**
 * Does this click close the phone's menu? A plain left click on a link does. A router's link has
 * already called preventDefault to navigate itself, so that can't tell a link that goes somewhere.
 */
function closesPhoneMenu(
  click: Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>,
  onLink: boolean,
): boolean {
  const plain = !click.metaKey && !click.ctrlKey && !click.shiftKey && !click.altKey;
  return click.button === 0 && plain && onLink;
}

function DoubleSidebar({
  defaultSiteOpen = true,
  siteOpen: siteOpenProp,
  onSiteOpenChange,
  className,
  children,
  ...props
}: React.ComponentProps<'div'> & {
  defaultSiteOpen?: boolean;
  siteOpen?: boolean;
  onSiteOpenChange?: (open: boolean) => void;
}) {
  const [siteOpenState, setSiteOpenState] = React.useState(defaultSiteOpen);
  const siteOpen = siteOpenProp ?? siteOpenState;
  const setSiteOpen = React.useCallback(
    (open: boolean) => {
      if (onSiteOpenChange) onSiteOpenChange(open);
      if (siteOpenProp === undefined) setSiteOpenState(open);
    },
    [onSiteOpenChange, siteOpenProp],
  );
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const isMobile = useIsMobile();
  if (!isMobile && mobileOpen) {
    setMobileOpen(false);
  }
  const [menu, setMenu] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => {
    const node = document.createElement('div');
    node.className = '[&>*+*]:border-t';
    setMenu(node);
  }, []);
  const attachMenu = React.useCallback(
    (container: HTMLDivElement | null) => {
      if (container && menu) {
        container.append(menu);
      }
    },
    [menu],
  );
  const value = React.useMemo(
    () => ({
      siteOpen,
      setSiteOpen,
      isMobile,
      menuOpen: mobileOpen,
      setMenuOpen: setMobileOpen,
      menu,
    }),
    [siteOpen, setSiteOpen, isMobile, mobileOpen, menu],
  );
  return (
    <DoubleSidebarContext.Provider value={value}>
      <div data-slot="double-sidebar" className={cn('flex h-svh w-full', className)} {...props}>
        {children}
      </div>
      {isMobile && (
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent
            side="left"
            showCloseButton={false}
            data-slot="double-sidebar-sheet"
            className="w-72 gap-0 overflow-x-hidden overflow-y-auto bg-sidebar p-0 text-sidebar-foreground"
          >
            <SheetHeader className="sr-only">
              <SheetTitle>Menu</SheetTitle>
              <SheetDescription>The platform's menu and the site's.</SheetDescription>
            </SheetHeader>
            <div ref={attachMenu} />
          </SheetContent>
        </Sheet>
      )}
    </DoubleSidebarContext.Provider>
  );
}

/*
 * A panel: a sidebar with a state of its own (its own provider, so its parts collapse with it),
 * which stays in the flow of the row rather than fixed to the screen's edge. On a phone it draws
 * in the slide-in menu instead, open, under the panels that mounted before it; the menu's node
 * outlives the sheet, so the panel keeps its state while the menu is closed. A click on a link in
 * it closes the menu (on the panel, not the sheet: a portal's events bubble through the panel).
 */
function Panel({
  collapsible,
  className,
  children,
}: {
  collapsible: 'icon' | 'offcanvas';
  className?: string;
  children: React.ReactNode;
}) {
  const { state } = useSidebar();
  const { isMobile, setMenuOpen, menu } = useDoubleSidebar();
  const collapsed = state === 'collapsed';
  if (isMobile) {
    if (!menu) {
      return null;
    }
    return createPortal(
      <Sidebar
        collapsible="none"
        className={cn('h-auto w-full', className)}
        onClick={(event) => {
          const onLink = event.target instanceof Element && !!event.target.closest('a[href]');
          if (closesPhoneMenu(event, onLink)) {
            setMenuOpen(false);
          }
        }}
      >
        {children}
      </Sidebar>,
      menu,
    );
  }
  return (
    <div
      data-slot="double-sidebar-panel"
      data-state={state}
      data-collapsible={collapsed ? collapsible : ''}
      className={cn(
        // The row's height, or the window's where the page scrolls the window (a row with no
        // height of its own): then it sticks to the top as the page scrolls past.
        'group group/panel sticky top-0 h-svh max-h-full shrink-0 self-start overflow-hidden transition-[width] duration-200 ease-linear motion-reduce:transition-none',
        !collapsed && 'w-(--sidebar-width)',
        collapsed && collapsible === 'icon' && 'w-(--sidebar-width-icon)',
        collapsed && collapsible === 'offcanvas' && 'w-0',
      )}
    >
      <Sidebar
        collapsible="none"
        aria-hidden={collapsed && collapsible === 'offcanvas' ? true : undefined}
        className={cn('h-full w-full border-r', className)}
      >
        {children}
      </Sidebar>
    </div>
  );
}

type PanelProps = {
  /** The panel's width when open (`--sidebar-width`), 15rem by default. */
  width?: string;
  /** The cookie that keeps the panel's open state (read it back with `readSidebarCookie`). */
  cookieName?: string;
  className?: string;
  children: React.ReactNode;
};

/** The platform's sidebar: collapses to an icon rail with the button in its header. */
function DoubleSidebarMain({
  width = '15rem',
  defaultOpen = true,
  open,
  onOpenChange,
  cookieName,
  className,
  children,
  keyboardShortcut: keyboardShortcutProp,
}: PanelProps & {
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The key that, with Ctrl or Cmd, folds and unfolds it (`b`); `false` for none. */
  keyboardShortcut?: string | false;
}) {
  const { isMobile } = useDoubleSidebar();
  let keyboardShortcut = keyboardShortcutProp;
  if (isMobile) {
    keyboardShortcut = false;
  }
  return (
    <SidebarProvider
      defaultOpen={defaultOpen}
      keyboardShortcut={keyboardShortcut}
      open={isMobile || open}
      onOpenChange={onOpenChange}
      cookieName={cookieName}
      className="min-h-0 w-auto flex-none max-md:hidden"
      style={{ '--sidebar-width': width, '--sidebar-width-icon': '3.25rem' } as React.CSSProperties}
    >
      <Panel collapsible="icon" className={className}>
        {children}
      </Panel>
    </SidebarProvider>
  );
}

/**
 * The chosen site's sidebar, beside the platform's: collapses to an icon rail too. Its state is
 * kept in `sidebar_site_state` however it changes, and Ctrl or Cmd+B folds only the platform's.
 */
function DoubleSidebarSite({
  width = '15rem',
  cookieName = SIDEBAR_SITE_COOKIE_NAME,
  className,
  children,
}: PanelProps) {
  const { siteOpen, setSiteOpen, isMobile } = useDoubleSidebar();
  const lastSiteOpen = React.useRef(siteOpen);
  React.useEffect(() => {
    if (lastSiteOpen.current === siteOpen) {
      return;
    }
    lastSiteOpen.current = siteOpen;
    writeSidebarCookie(cookieName, siteOpen);
  }, [cookieName, siteOpen]);
  return (
    <SidebarProvider
      open={isMobile || siteOpen}
      onOpenChange={setSiteOpen}
      cookieName={cookieName}
      keyboardShortcut={false}
      className="min-h-0 w-auto flex-none max-md:hidden"
      style={{ '--sidebar-width': width, '--sidebar-width-icon': '3.25rem' } as React.CSSProperties}
    >
      <Panel collapsible="icon" className={className}>
        {children}
      </Panel>
    </SidebarProvider>
  );
}

/**
 * The button that collapses the sidebar it's in, and expands it again: inside the sidebar, at
 * the end of its header. Works in any sidebar (it sets the nearest SidebarProvider's state).
 */
function SidebarCollapseButton({
  className,
  onClick,
  ...props
}: React.ComponentProps<typeof Button>) {
  const { open, setOpen } = useSidebar();
  return (
    <Button
      data-slot="sidebar-collapse-button"
      variant="ghost"
      size="icon-sm"
      aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'}
      aria-expanded={open}
      className={cn('shrink-0', className)}
      onClick={(event) => {
        onClick?.(event);
        setOpen(!open);
      }}
      {...props}
    >
      {open ? <PanelLeftClose /> : <PanelLeftOpen />}
    </Button>
  );
}

/**
 * A panel's header: its icon (a mark, the site's icon), its name and, at the end, its collapse
 * button, which shows while the pointer is over the panel or it has the keys' focus (it keeps its
 * place either way). Collapsed to icons, only the icon shows, and it swaps for the expand button
 * the same way. In the phone's menu it has no collapse button.
 */
function DoubleSidebarHeader({
  icon,
  className,
  children,
  ...props
}: React.ComponentProps<'div'> & { icon?: React.ReactNode }) {
  const { state, isMobile } = useSidebar();
  const reveal =
    'opacity-0 transition-opacity group-hover/panel:opacity-100 group-focus-within/panel:opacity-100 focus-visible:opacity-100';
  if (state === 'collapsed') {
    return (
      <SidebarHeader className={cn('items-center', className)} {...props}>
        <div className="relative flex size-8 items-center justify-center">
          <span
            aria-hidden
            className="flex items-center justify-center transition-opacity group-hover/panel:opacity-0 group-focus-within/panel:opacity-0 [&_svg]:size-5"
          >
            {icon}
          </span>
          <SidebarCollapseButton className={cn('absolute inset-0 m-auto', reveal)} />
        </div>
      </SidebarHeader>
    );
  }
  return (
    <SidebarHeader className={cn('flex-row items-center gap-2', className)} {...props}>
      {icon && (
        <span aria-hidden className="flex shrink-0 items-center [&_svg]:size-5">
          {icon}
        </span>
      )}
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
      {!isMobile && <SidebarCollapseButton className={reveal} />}
    </SidebarHeader>
  );
}

/**
 * The button that opens the phone's menu, for the app's top bar (shown only on a phone). Inside
 * DoubleSidebar.
 */
function DoubleSidebarTrigger({
  className,
  onClick,
  ...props
}: React.ComponentProps<typeof Button>) {
  const { menuOpen, setMenuOpen } = useDoubleSidebar();
  return (
    <Button
      data-slot="double-sidebar-trigger"
      variant="ghost"
      size="icon-sm"
      aria-label="Menu"
      aria-expanded={menuOpen}
      className={cn('md:hidden', className)}
      onClick={(event) => {
        onClick?.(event);
        setMenuOpen(!menuOpen);
      }}
      {...props}
    >
      <MenuIcon />
    </Button>
  );
}

/** A panel's name, in its header: one line. */
function DoubleSidebarTitle({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="double-sidebar-title"
      className={cn('min-w-0 flex-1 truncate text-sm font-semibold', className)}
      {...props}
    />
  );
}

export {
  DoubleSidebar,
  DoubleSidebarHeader,
  DoubleSidebarMain,
  DoubleSidebarSite,
  DoubleSidebarTitle,
  DoubleSidebarTrigger,
  SidebarCollapseButton,
  closesPhoneMenu,
  useDoubleSidebar,
};
