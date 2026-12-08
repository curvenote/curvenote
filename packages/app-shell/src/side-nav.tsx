import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type CSSProperties,
  type RefObject,
  type ReactNode,
} from 'react';
import { Link, useLocation, type Location, type PrefetchBehavior } from 'react-router';
import {
  ChevronDown,
  ChevronLeft,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { cn } from './cn.js';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './tooltip.js';
import { ScrollArea } from './scroll-area.js';

/**
 * A side menu in the manner of the Google Cloud console: a titled header, items with icons,
 * sections with headings that fold, items that nest, and a button that folds the whole menu
 * to a rail of icons (with the labels as tooltips). Nothing in it knows about any one demo:
 * a page passes its sections, and the menu works out what's active from the address.
 */

/** An item's or menu's icon: a Lucide icon, or any component that takes a `className`. */
export type NavIcon = ComponentType<{ className?: string }>;

export interface SideNavItem {
  id: string;
  label: string;
  icon: NavIcon;
  /** Where it goes. A `#hash` goes to part of a page; `external` opens a new tab. */
  to?: string;
  external?: boolean;
  /** Active only on exactly this page, not the pages below it. */
  end?: boolean;
  /** Decide active yourself, when the address alone can't (a tab in the query, say). */
  active?: boolean;
  /** A count or note after the label; folded, a dot on the icon. */
  badge?: ReactNode;
  isNew?: boolean;
  /** A "Beta" tag after the label. */
  isBeta?: boolean;
  /** Shown but not a link, and never active: a step not reached yet, say. */
  disabled?: boolean;
  /** Items under this one, indented. Shown while this or one of them is active, or `open`. */
  children?: SideNavItem[];
  open?: boolean;
  /** A folder of pages: a caret after the label opens and shuts it (pointing down while open). */
  caret?: boolean;
}

export interface SideNavSection {
  id: string;
  /** A heading that folds the section. No label, no heading. */
  label?: string;
  /** The heading is also a link (a back arrow before it, like a page you came down from). */
  to?: string;
  items: SideNavItem[];
  /** Folded to start with. The reader's own folding wins after that. */
  defaultOpen?: boolean;
  /** Indented under the section before it, with a line down the side. */
  nested?: boolean;
}

export interface SideNavProps {
  title: string;
  icon: NavIcon;
  /** Where the title goes. */
  to?: string;
  sections: SideNavSection[];
  /**
   * Under the title: what the menu is about. {@link SiteHeader} and {@link WorkHeader} are
   * ready-made, or pass your own (read `useSideNav().folded` to fit the rail of icons).
   */
  header?: ReactNode;
  /** Pinned to the bottom, under a line, like "Release notes". */
  footerItems?: SideNavItem[];
  /**
   * At the bottom, above the footer items, folded or not: read `useSideNav().folded` to fit the rail of icons
   * (as {@link GettingStarted} does).
   */
  children?: ReactNode;
  /** The color of the bar beside the active item. */
  accent?: string;
  /**
   * When the menu's links load their page ahead of a click, as React Router's `<Link prefetch>`:
   * `intent` loads it on hover or focus. Off by default.
   */
  prefetch?: PrefetchBehavior;
  /** Remembers whether the menu is folded, in this browser. */
  storageKey?: string;
  /**
   * The screen width the menu docks open from (`md` 768px, `lg` 1024px, `xl` 1280px). Narrower,
   * it docks as its rail of icons, and opening it floats it over the page until you go somewhere,
   * press Escape or click outside it. Without it, the menu docks open or folded as last left.
   */
  dockAt?: DockAt;
  /**
   * Its place in a {@link SideNavGroup}: 0 for the main menu, 1 for the menu beside it. When a
   * menu floats open over the page, the ones after it move across to stay beside it.
   */
  level?: number;
  className?: string;
}

/** Tooltips from this width up; narrower is a phone or a tablet. */
const TIPS_FROM = '(min-width: 1024px)';

/** How much further a menu reaches when it floats open: from its rail to the open menu. */
const FLOAT_REACH = 256 - 56;

interface SideNavGroupValue {
  /** The menus floating open over the page, by `storageKey`, with their level. */
  floating: Record<string, number>;
  setFloating: (key: string, level: number, open: boolean) => void;
  closeAll: () => void;
}

const SideNavGroupContext = createContext<SideNavGroupValue | null>(null);

/**
 * Menus that sit side by side (the main menu, then the one beside it) and float over the page
 * together: one that opens over the page moves the ones after it across, so they stay beside
 * it, and one scrim closes them all. Narrower than `linkBelow`, opening one closes the others.
 */
export function SideNavGroup({
  linkBelow = 'md',
  children,
}: {
  linkBelow?: DockAt;
  children: ReactNode;
}) {
  const [floating, setAll] = useState<Record<string, number>>({});
  const value: SideNavGroupValue = {
    floating,
    setFloating: (key, level, open) =>
      setAll((all) => {
        if (!open) {
          const rest = { ...all };
          delete rest[key];
          return rest;
        }
        const linked = !window.matchMedia(DOCK_QUERY[linkBelow]).matches;
        return linked ? { [key]: level } : { ...all, [key]: level };
      }),
    closeAll: () => setAll({}),
  };
  return <SideNavGroupContext.Provider value={value}>{children}</SideNavGroupContext.Provider>;
}

/** How far a menu moves across for the menus before it in its group that float open. */
export function floatShift(floating: Record<string, number>, level: number): number {
  return Object.values(floating).filter((l) => l < level).length * FLOAT_REACH;
}

export type DockAt = 'md' | 'lg' | 'xl';

const DOCK_QUERY: Record<DockAt, string> = {
  md: '(min-width: 768px)',
  lg: '(min-width: 1024px)',
  xl: '(min-width: 1280px)',
};

/** Open from its breakpoint up, in CSS, so the first paint is already the right width. */
const DOCKED_OPEN: Record<DockAt, string> = { md: 'md:w-64', lg: 'lg:w-64', xl: 'xl:w-64' };

/*
 * Until the page is running it can't know how the menu was left (that's in this browser's
 * storage) or how wide the screen is. So the server draws the menu both ways, folded and open,
 * and a script in the menu marks it `data-saved="folded"` as the page loads, before it paints;
 * CSS then shows the one that fits, at the width that fits, and nothing moves as the page starts.
 */
type Fit = DockAt | 'always';
/** The menu's width before the page runs: open where it docks, unless it was left folded. */
const FIRST_WIDTH: Record<Fit, string> = {
  md: 'w-14 md:w-64 data-[saved=folded]:md:w-14',
  lg: 'w-14 lg:w-64 data-[saved=folded]:lg:w-14',
  xl: 'w-14 xl:w-64 data-[saved=folded]:xl:w-14',
  always: 'w-64 data-[saved=folded]:w-14',
};
/** Its rail: narrower than where it docks, or left folded. */
const FIRST_RAIL: Record<Fit, string> = {
  md: 'flex md:hidden group-data-[saved=folded]/nav:flex',
  lg: 'flex lg:hidden group-data-[saved=folded]/nav:flex',
  xl: 'flex xl:hidden group-data-[saved=folded]/nav:flex',
  always: 'hidden group-data-[saved=folded]/nav:flex',
};
/** Its open menu: where it docks, and not left folded. */
const FIRST_OPEN: Record<Fit, string> = {
  md: 'hidden md:flex group-data-[saved=folded]/nav:hidden',
  lg: 'hidden lg:flex group-data-[saved=folded]/nav:hidden',
  xl: 'hidden xl:flex group-data-[saved=folded]/nav:hidden',
  always: 'flex group-data-[saved=folded]/nav:hidden',
};

/** Runs as the menu is read, before it paints: marks it folded if it was left folded. */
function markSaved(key: string) {
  return `try{if(localStorage.getItem(${JSON.stringify(key)})==='folded')document.currentScript.parentElement.setAttribute('data-saved','folded')}catch(e){}`;
}

/**
 * How a menu is laid out. Where it docks, as last left (open or folded). Narrower, it docks as
 * its rail; opening it shows it over the page, and only a choice made where it docks is kept.
 */
export function menuLayout({
  docked,
  savedFolded,
  overlay,
}: {
  docked: boolean;
  savedFolded: boolean;
  overlay: boolean;
}): { folded: boolean; overlay: boolean; saves: boolean } {
  if (docked) return { folded: savedFolded, overlay: false, saves: true };
  return { folded: !overlay, overlay, saves: false };
}

export function SideNav({
  title,
  icon: TitleIcon,
  to,
  sections,
  header,
  footerItems,
  children,
  accent = 'currentColor',
  prefetch,
  storageKey = 'side-nav',
  dockAt,
  level = 0,
  className,
}: SideNavProps) {
  const location = useLocation();
  const docked = useMediaQuery(dockAt ? DOCK_QUERY[dockAt] : undefined);
  const hydrated = useHydrated();
  const fit: Fit = dockAt ?? 'always';
  const [savedFolded, setSavedFolded, animate] = useFolded(storageKey, !dockAt);
  const group = useContext(SideNavGroupContext);
  const [ownOverlay, setOwnOverlay] = useState(false);
  const overlayOpen = group ? storageKey in group.floating : ownOverlay;
  const setOverlayOpen = (open: boolean) =>
    group ? group.setFloating(storageKey, level, open) : setOwnOverlay(open);
  const closeOverlays = () => (group ? group.closeAll() : setOwnOverlay(false));
  const { folded, overlay, saves } = menuLayout({ docked, savedFolded, overlay: overlayOpen });
  // Docked, it no longer floats: so the menus after it stop making room for it.
  useEffect(() => {
    if (docked && overlayOpen) setOverlayOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docked, overlayOpen]);
  const shift = group ? floatShift(group.floating, level) : 0;
  // One scrim for the group, behind the first menu floating open.
  const scrim = overlay && (!group || Math.min(...Object.values(group.floating)) === level);
  // A menu after it floating open has its scrim over the page: this one stays above it, so a tap
  // on it opens it rather than closing everything.
  const overScrim = !overlay && !!group && Object.values(group.floating).some((l) => l > level);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  // The screen as it is now, not as last reported: a width change may not have arrived yet.
  const toggle = () => {
    const dockedNow = !dockAt || window.matchMedia(DOCK_QUERY[dockAt]).matches;
    if (dockedNow && saves) setSavedFolded(!savedFolded);
    else if (!dockedNow) setOverlayOpen(!overlayOpen);
  };
  const navRef = useRef<HTMLElement>(null);
  useOverlay(overlay, () => setOverlayOpen(false), closeOverlays, navRef, location.key);
  // The list's scroller, followed as it changes: before hydration both the rail and the open
  // menu are drawn, and the one kept afterwards is a new element.
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const { above, below } = useScrollEdges(viewport);
  const style = { '--side-nav-accent': accent } as CSSProperties;

  /** The menu's contents, folded to its rail or open. */
  const contents = (f: boolean) => (
    <SideNavContext.Provider value={{ folded: f, prefetch }}>
      <div className={cn('flex h-14 items-center gap-2 px-3', f && 'justify-center px-0')}>
        {f ? (
          <Tip label={`Open the ${title} menu`}>
            <button
              type="button"
              onClick={toggle}
              aria-label={`Open the ${title} menu`}
              className="cursor-pointer group/open flex size-9 items-center justify-center hover:bg-muted"
            >
              <TitleIcon className="size-5 text-muted-foreground group-hover/nav:hidden group-focus-visible/open:hidden" />
              <PanelLeftOpen className="hidden size-5 group-hover/nav:block group-focus-visible/open:block" />
            </button>
          </Tip>
        ) : (
          <>
            <TitleIcon className="size-5 shrink-0 text-muted-foreground" />
            {to ? (
              <Link
                to={to}
                title={title}
                className="flex-1 truncate text-lg font-medium text-foreground no-underline"
              >
                {title}
              </Link>
            ) : (
              <span className="flex-1 truncate text-lg font-medium" title={title}>
                {title}
              </span>
            )}
            <Tip label="Fold the menu to icons">
              <button
                type="button"
                onClick={toggle}
                aria-label="Fold the menu to icons"
                className="cursor-pointer flex size-8 items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <PanelLeftClose className="size-4" />
              </button>
            </Tip>
          </>
        )}
      </div>

      {header}

      <div className="relative flex min-h-0 flex-1 flex-col">
        <ScrollArea viewportRef={setViewport} className="min-h-0 flex-1">
          <div className="pb-4">
            {sections.map((s) => {
              const open = openSections[s.id] ?? s.defaultOpen ?? true;
              const setOpen = (o: boolean) => setOpenSections((m) => ({ ...m, [s.id]: o }));
              return (
                <Section
                  key={s.id}
                  section={s}
                  open={open}
                  onOpen={setOpen}
                  folded={f}
                  location={location}
                />
              );
            })}
          </div>
        </ScrollArea>
        {/* More above or below: the list fades out along that edge. */}
        <EdgeShadow edge="top" shown={above} />
        <EdgeShadow edge="bottom" shown={below} />
      </div>

      {children != null && children !== false && <div className="pb-3">{children}</div>}

      {footerItems?.length ? (
        <div className="border-t border-border py-2">
          {footerItems.map((item) => (
            <Item key={item.id} item={item} folded={f} location={location} depth={0} />
          ))}
        </div>
      ) : null}
    </SideNavContext.Provider>
  );

  return (
    <SideNavContext.Provider value={{ folded, prefetch }}>
      {/* Its own provider, so the menu's tooltips work in any app. */}
      <TooltipProvider delayDuration={300}>
        <Overlaid
          when={overlay}
          scrim={scrim}
          shift={shift}
          className={className}
          onClose={closeOverlays}
        >
          <nav
            ref={navRef}
            aria-label={title}
            role={overlay ? 'dialog' : undefined}
            aria-modal={overlay || undefined}
            style={!overlay && shift ? { ...style, transform: `translateX(${shift}px)` } : style}
            // The script below sets `data-saved` before React starts; React then sets it too.
            suppressHydrationWarning
            data-saved={hydrated && savedFolded ? 'folded' : undefined}
            data-folded={(hydrated && folded) || undefined}
            className={cn(
              // Solid, so nothing shows through it where it sits or floats over the page.
              'group/nav flex shrink-0 flex-col border-r border-border bg-background',
              animate && 'transition-[width] duration-200',
              !hydrated
                ? FIRST_WIDTH[fit]
                : dockAt && !savedFolded
                  ? cn('w-14', DOCKED_OPEN[dockAt])
                  : folded
                    ? 'w-14'
                    : 'w-64',
              className,
              // Moved across beside a menu floating open before it: over the page too.
              // (Sticky already, in SCMS, so z-index applies.)
              !overlay && shift > 0 && 'z-50',
              overScrim && 'z-[60]',
              // Over the page: in the rail's place, the width of the open menu.
              overlay && 'absolute inset-y-0 left-0 z-50 h-full w-64',
            )}
          >
            <script dangerouslySetInnerHTML={{ __html: markSaved(storageKey) }} />
            {hydrated ? (
              contents(folded)
            ) : (
              <>
                <div className={cn('min-h-0 flex-1 flex-col', FIRST_RAIL[fit])}>
                  {contents(true)}
                </div>
                <div className={cn('min-h-0 flex-1 flex-col', FIRST_OPEN[fit])}>
                  {contents(false)}
                </div>
              </>
            )}
          </nav>
        </Overlaid>
      </TooltipProvider>
    </SideNavContext.Provider>
  );
}

const SideNavContext = createContext<{ folded: boolean; prefetch?: PrefetchBehavior }>({
  folded: false,
});

/** The menu you're inside: whether it's folded to icons. */
export function useSideNav() {
  return useContext(SideNavContext);
}

function Section({
  section,
  open,
  onOpen,
  folded,
  location,
}: {
  section: SideNavSection;
  open: boolean;
  onOpen: (open: boolean) => void;
  folded: boolean;
  location: Location;
}) {
  const { label, to, items, nested } = section;
  // A heading with nothing under it is only a way back up.
  const foldable = items.length > 0;
  // Folded with the page you're on inside it, the heading is lit in its place.
  const holdsHere = foldable && !open && items.some((i) => within(i, location));
  const here = 'bg-muted text-foreground shadow-[inset_3px_0_0_var(--side-nav-accent)]';
  return (
    <div
      className={cn(label && 'mt-3 first:mt-0', nested && !folded && 'ml-5 border-l border-border')}
    >
      {label &&
        (folded && !foldable ? (
          to ? (
            <Tip label={label}>
              <Link
                to={to}
                aria-label={label}
                className="mb-2 flex h-9 w-full items-center justify-center border-y border-border bg-muted text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              >
                <ChevronLeft className="size-4" />
              </Link>
            </Tip>
          ) : null
        ) : !foldable && to ? (
          // A heading with nothing under it is a way back up: a button, not a heading.
          <Link
            to={to}
            title={label}
            className="mb-2 flex h-9 w-full items-center gap-1.5 border-y border-border bg-muted px-4 text-sm font-medium text-foreground no-underline hover:bg-muted/60"
          >
            <ChevronLeft className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{label}</span>
          </Link>
        ) : folded ? (
          <Tip label={`${open ? 'Fold' : 'Open'} ${label}`}>
            <button
              type="button"
              onClick={() => onOpen(!open)}
              aria-expanded={open}
              aria-label={label}
              className={cn(
                'mx-auto flex h-8 w-9 cursor-pointer items-center justify-center text-muted-foreground hover:bg-muted',
                holdsHere && here,
              )}
            >
              <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
            </button>
          </Tip>
        ) : (
          <div className={cn('flex h-9 items-center gap-1 pr-2 pl-4', holdsHere && here)}>
            {to ? (
              <Link
                to={to}
                title={label}
                className="flex min-w-0 flex-1 items-center gap-1 text-sm font-semibold text-foreground no-underline hover:underline"
              >
                <ChevronLeft className="-ml-1 size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{label}</span>
              </Link>
            ) : (
              <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={label}>
                {label}
              </span>
            )}
            {foldable && (
              <button
                type="button"
                onClick={() => onOpen(!open)}
                aria-expanded={open}
                aria-label={`${open ? 'Fold' : 'Open'} ${label}`}
                className="cursor-pointer flex size-7 shrink-0 items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
              </button>
            )}
          </div>
        ))}
      {label && foldable ? (
        <Slide open={open}>
          {items.map((item) => (
            <Item key={item.id} item={item} folded={folded} location={location} depth={0} />
          ))}
        </Slide>
      ) : (
        items.map((item) => (
          <Item key={item.id} item={item} folded={folded} location={location} depth={0} />
        ))
      )}
    </div>
  );
}

function Item({
  item,
  folded,
  location,
  depth,
}: {
  item: SideNavItem;
  folded: boolean;
  location: Location;
  depth: number;
}) {
  const { label, icon: Icon, to, external, badge, isNew, isBeta, children, caret } = item;
  const { prefetch } = useSideNav();
  const active = isActive(item, location);
  const opens =
    !!children?.length && (item.open || active || children.some((c) => within(c, location)));
  // A folder's caret opens or shuts it by hand; going to another page hands it back.
  const folder = !!caret && !!children?.length && !folded;
  const [mine, setMine] = useState<boolean | null>(null);
  useEffect(() => setMine(null), [location.pathname]);
  const showChildren = !!children?.length && (folder && mine !== null ? mine : opens);
  // A shut folder holding the page you're on is lit in its place.
  const lit = active || (folder && !showChildren && children!.some((c) => within(c, location)));
  const row = cn(
    'relative flex h-9 items-center gap-3 border-l-[3px] text-sm no-underline',
    folded ? 'mx-auto w-full justify-center' : folder ? 'pr-10' : 'pr-3',
    lit
      ? 'border-(--side-nav-accent) bg-muted font-semibold text-foreground'
      : 'border-transparent text-muted-foreground hover:bg-muted/70 hover:text-foreground',
    item.disabled && 'pointer-events-none opacity-60',
  );
  const pad = folded ? undefined : { paddingLeft: `${0.8 + depth * 1.25}rem` };
  // Folded, the row is only its icon: the label names the link for screen readers.
  const name = folded ? label : undefined;
  const content = (
    <>
      <Icon className={cn('size-4 shrink-0', lit && 'text-foreground')} />
      {!folded && (
        <>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {isNew && (
            <span className="rounded-xs bg-sky-700 px-1.5 py-px text-[11px] leading-4 font-medium text-white">
              New
            </span>
          )}
          {isBeta && (
            <span className="rounded-xs border border-amber-600 px-1.5 text-[11px] leading-4 font-medium text-amber-700 dark:border-amber-400 dark:text-amber-300">
              Beta
            </span>
          )}
          {badge != null && badge !== false && <span className="shrink-0">{badge}</span>}
          {external && <ExternalLink className="size-3.5 shrink-0" />}
        </>
      )}
      {folded && badge != null && badge !== false && (
        <span className="absolute top-1.5 right-3 size-2 rounded-full bg-(--side-nav-accent)" />
      )}
    </>
  );
  const link = item.disabled ? (
    <span aria-disabled="true" aria-label={name} className={row} style={pad}>
      {content}
    </span>
  ) : external ? (
    <a href={to} target="_blank" rel="noreferrer" aria-label={name} className={row} style={pad}>
      {content}
    </a>
  ) : (
    <Link
      prefetch={prefetch}
      to={to ?? '#'}
      className={row}
      style={pad}
      aria-current={active ? 'page' : undefined}
      aria-label={name}
      preventScrollReset={to?.startsWith('#')}
    >
      {content}
    </Link>
  );
  return (
    <>
      {folded ? (
        <Tip label={label}>{link}</Tip>
      ) : folder ? (
        <div className="relative">
          {link}
          <button
            type="button"
            onClick={() => setMine(!showChildren)}
            aria-expanded={showChildren}
            aria-label={`${showChildren ? 'Fold' : 'Open'} ${label}`}
            className="absolute top-1/2 right-2 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ChevronDown
              className={cn('size-4 transition-transform', !showChildren && '-rotate-90')}
            />
          </button>
        </div>
      ) : (
        link
      )}
      {folder ? (
        <Slide open={showChildren}>
          {children!.map((c) => (
            <Item key={c.id} item={c} folded={folded} location={location} depth={depth + 1} />
          ))}
        </Slide>
      ) : (
        showChildren &&
        children!.map((c) => (
          <Item key={c.id} item={c} folded={folded} location={location} depth={depth + 1} />
        ))
      )}
    </>
  );
}

/**
 * What a folder or a section holds: always drawn, it slides open and shut; shut, it can't be
 * reached (by keyboard or a screen reader).
 */
function Slide({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
        open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
      )}
      inert={!open}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

/** Whether a menu's tooltips show: not on a phone or tablet, where they'd only follow a tap. */
export function useShowTips(): boolean {
  return useMediaQuery(TIPS_FROM);
}

export function Tip({ label, children }: { label: string; children: ReactNode }) {
  const show = useShowTips();
  if (!show) return <>{children}</>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

/** Is this item the page you're on? Links to part of a page (`#…`) never are. */
export function isActive(item: SideNavItem, location: Location): boolean {
  if (item.disabled) {
    return false;
  }
  if (item.active !== undefined) return item.active;
  if (!item.to || item.external) return false;
  const url = new URL(item.to, 'http://x');
  if (url.hash) return false;
  const path = url.pathname.replace(/\/$/, '');
  const here = location.pathname.replace(/\/$/, '');
  const onPath = item.end ? here === path : here === path || here.startsWith(`${path}/`);
  if (!onPath) return false;
  const want = url.searchParams;
  const have = new URLSearchParams(location.search);
  return [...want.keys()].every((k) => have.get(k) === want.get(k));
}

/** This item, or anything under it, is the page you're on. */
function within(item: SideNavItem, location: Location): boolean {
  return isActive(item, location) || !!item.children?.some((c) => within(c, location));
}

/**
 * The top or bottom of the menu's list fading out while there's more past it: a fade from the
 * menu's own background (`bg-background`, white or black), so the items look like they run on
 * under it rather than under a shadow.
 */
function EdgeShadow({ edge, shown }: { edge: 'top' | 'bottom'; shown: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-x-0 z-10 h-8 from-background to-transparent transition-opacity duration-150',
        edge === 'top' ? 'top-0 bg-gradient-to-b' : 'bottom-0 bg-gradient-to-t',
        shown ? 'opacity-100' : 'opacity-0',
      )}
    />
  );
}

/** Is there more to scroll to above, and below? Checked as it scrolls, and as it or its content resizes. */
function useScrollEdges(el: HTMLDivElement | null): { above: boolean; below: boolean } {
  const [edges, setEdges] = useState({ above: false, below: false });
  useEffect(() => {
    if (!el) return;
    const check = () => {
      const above = el.scrollTop > 1;
      const below = el.scrollHeight - el.scrollTop - el.clientHeight > 1;
      setEdges((e) => (e.above === above && e.below === below ? e : { above, below }));
    };
    check();
    el.addEventListener('scroll', check, { passive: true });
    const observer = new ResizeObserver(check);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => {
      el.removeEventListener('scroll', check);
      observer.disconnect();
    };
  }, [el]);
  return edges;
}

function useFolded(
  key: string,
  narrowStartsFolded: boolean,
): [boolean, (folded: boolean) => void, boolean] {
  // Read straight away, not after the first paint: menus mount afresh as you move between
  // pages, and an open-then-fold flicker reads as the menu resizing. (Rendered only in the
  // browser; on the server there's nothing stored, so it starts open.)
  const [folded, setFolded] = useState(() => storedFolded(key, narrowStartsFolded));
  // Animate only a fold you asked for, never one restored on arrival.
  const [animate, setAnimate] = useState(false);
  useEffect(() => setFolded(storedFolded(key, narrowStartsFolded)), [key, narrowStartsFolded]);
  const set = (f: boolean) => {
    setAnimate(true);
    setFolded(f);
    try {
      localStorage.setItem(key, f ? 'folded' : 'open');
    } catch {
      // Not remembered, then.
    }
  };
  return [folded, set, animate];
}

/**
 * Folded or not, as last left in this browser; folded on narrow screens to begin with, unless
 * the menu docks by screen width (`dockAt`), which does that itself.
 */
function storedFolded(key: string, narrowStartsFolded: boolean): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = localStorage.getItem(key);
    if (saved !== null) return saved === 'folded';
  } catch {
    // Storage can be blocked.
  }
  return narrowStartsFolded && window.matchMedia('(max-width: 767px)').matches;
}

/** False while the page is drawn on the server and as it first starts, then true. */
function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/** Whether `query` matches, kept up to date as the window resizes; always true without one. */
function useMediaQuery(query: string | undefined): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (!query) return () => {};
      const media = window.matchMedia(query);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    () => (query ? window.matchMedia(query).matches : true),
    // The server draws it docked; CSS has already given it the right width.
    () => true,
  );
}

/**
 * While a menu is over the page: it closes when you go somewhere or press Escape, focus moves
 * into it and Tab stays inside, and focus goes back to the rail's button when it closes.
 */
function useOverlay(
  open: boolean,
  close: () => void,
  closeAll: () => void,
  nav: RefObject<HTMLElement | null>,
  locationKey: string,
) {
  const closeRef = useRef(close);
  closeRef.current = close;
  const closeAllRef = useRef(closeAll);
  closeAllRef.current = closeAll;
  const wasOpen = useRef(false);
  useEffect(() => closeRef.current(), [locationKey]);
  useEffect(() => {
    if (!open) {
      if (wasOpen.current) nav.current?.querySelector<HTMLElement>('button')?.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    const el = nav.current;
    el?.querySelector<HTMLElement>('a, button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return closeAllRef.current();
      if (e.key !== 'Tab' || !el) return;
      const all = [...el.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')];
      const first = all[0];
      const last = all[all.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, nav]);
}

/**
 * Keeps the menu's place in the layout (its rail, with the menu's own classes, so it still
 * sticks) while the menu floats over the page, with a scrim behind it that closes it.
 */
function Overlaid({
  when,
  scrim,
  shift,
  className,
  onClose,
  children,
}: {
  when: boolean;
  scrim: boolean;
  shift: number;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!when) return <>{children}</>;
  return (
    <div
      className={cn('relative z-50 w-14 shrink-0', className)}
      style={shift ? { transform: `translateX(${shift}px)` } : undefined}
    >
      {scrim && <div aria-hidden className="fixed inset-0 bg-black/40" onClick={onClose} />}
      {children}
    </div>
  );
}
