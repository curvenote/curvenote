import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { useLocation } from 'react-router';
import { cn } from './cn.js';
import { ScrollArea } from './scroll-area.js';
import type { NavIcon } from './side-nav.js';

/** The element the page scrolls in: a {@link PageFrame}'s scroll area, or (none) the window. */
const PageScrollContext = createContext<RefObject<HTMLDivElement | null> | null>(null);

/**
 * The page beside the menus: its contents in a scroll area, clipped at its edges, with the
 * breadcrumbs stuck to its top — and, once the page's title has scrolled up under them,
 * the title too, with its icon — and a thin footer that's always there.
 *
 * For a page that scrolls the window instead, put a {@link PageBar} at its top and a
 * {@link PageFooter} at its bottom yourself.
 */
export function PageFrame({
  head,
  children,
  titleClassName,
  icon,
  footer,
}: {
  /** What sticks at the top: breadcrumbs, say. */
  head: ReactNode;
  children: ReactNode;
  /** How the page's title looks in the bar, to match its heading. */
  titleClassName?: string;
  /** Beside the title in the bar: the page's menu icon, say. */
  icon?: NavIcon;
  /** The thin line under the page; "Powered by Curvenote" without one, none with `false`. */
  footer?: ReactNode | false;
}) {
  const { pathname } = useLocation();
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);

  // A new page starts at its top.
  useEffect(() => {
    viewport.current?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <PageScrollContext.Provider value={viewport}>
      <main className="flex min-w-0 flex-1 flex-col">
        <ScrollArea className="min-h-0 flex-1" viewportRef={viewport}>
          <PageBar icon={icon} titleClassName={titleClassName} contentRef={content}>
            {head}
          </PageBar>
          <div ref={content} className="mx-auto max-w-[1100px] px-6 pt-2 pb-10 md:px-8">
            {children}
          </div>
        </ScrollArea>
        {footer !== false && <PageFooter>{footer}</PageFooter>}
      </main>
    </PageScrollContext.Provider>
  );
}

/**
 * The bar stuck to the top of the page, with its breadcrumbs (its children); once the page's
 * title (its first `h1`) has scrolled up under it, the title joins them, with `icon` beside
 * it. Inside a {@link PageFrame} it watches the frame's scroll area, elsewhere the window.
 */
export function PageBar({
  children,
  icon: Icon,
  titleClassName = 'text-base font-semibold',
  contentRef,
  followTitle = true,
  className,
  innerClassName = 'mx-auto max-w-[1100px] px-6 md:px-8',
}: {
  /** The breadcrumbs, say. */
  children: ReactNode;
  icon?: NavIcon;
  /** How the page's title looks in the bar, to match its heading. */
  titleClassName?: string;
  /** Where to look for the page's title; the bar's parent without one. */
  contentRef?: RefObject<HTMLElement | null>;
  /** Show the title once it's scrolled under; off when the breadcrumbs already end with it. */
  followTitle?: boolean;
  className?: string;
  /** The width and padding of what's in the bar, to line up with the page. */
  innerClassName?: string;
}) {
  // Every arrival, a new address or the same one with a new query: the page may be new.
  const { key } = useLocation();
  const root = useContext(PageScrollContext);
  const bar = useRef<HTMLDivElement>(null);
  /** The page's title, while it's scrolled out of sight. */
  const [title, setTitle] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);

  // Scrolled at all: a line under the bar.
  useEffect(() => {
    const target: HTMLElement | Window = root?.current ?? window;
    const check = () => {
      const top = target instanceof Window ? target.scrollY : target.scrollTop;
      setScrolled(top > 0);
    };
    check();
    target.addEventListener('scroll', check, { passive: true });
    return () => target.removeEventListener('scroll', check);
  }, [root]);

  // Watch the page's title (its first h1 outside the bar) go under the bar, as the page
  // scrolls. Measured each time rather than through an IntersectionObserver, whose margin
  // (the bar's height) would be fixed at the start, before the page's styles may have arrived.
  useEffect(() => {
    setTitle(null);
    if (!followTitle) return;
    const within = contentRef?.current ?? bar.current?.parentElement;
    const h1 = [...(within?.querySelectorAll('h1') ?? [])].find((h) => !bar.current?.contains(h));
    if (!h1) return;
    const text = h1.textContent ?? '';
    const target: HTMLElement | Window = root?.current ?? window;
    let frame = 0;
    const check = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const edge = bar.current?.getBoundingClientRect().bottom;
        const { top, height } = h1.getBoundingClientRect();
        // In the bar once it's more than half under it.
        const under = edge !== undefined && h1.isConnected && top + height / 2 < edge;
        setTitle(under ? text : null);
      });
    };
    check();
    target.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    // And as the bar or the title change size (the page's styles arriving, say).
    const resized = new ResizeObserver(check);
    if (bar.current) resized.observe(bar.current);
    resized.observe(h1);
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      target.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
  }, [key, root, contentRef, followTitle]);

  return (
    <div
      ref={bar}
      data-name="page-bar"
      className={cn(
        'sticky top-0 z-20 bg-background/95 backdrop-blur',
        scrolled && !title && 'border-b border-border',
        className,
      )}
    >
      {/* As tall as a menu's title row (SideNav's h-14), so the crumbs line up with its title. */}
      <div className={cn('flex min-h-14 flex-col justify-center', innerClassName)}>{children}</div>
      {/* The title hangs below the bar rather than growing it: a taller bar would push
          the page down, bring the title back into view, and take it out again, forever. */}
      {title && (
        <div className="absolute inset-x-0 top-full border-b border-border bg-inherit pb-2 backdrop-blur">
          <div className={cn('flex items-center gap-2', innerClassName)}>
            {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" />}
            <p className={cn('min-w-0 truncate leading-tight', titleClassName)}>{title}</p>
          </div>
        </div>
      )}
    </div>
  );
}

/** The thin line under the page: its children, or "Powered by Curvenote". */
export function PageFooter({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <footer
      data-name="page-footer"
      className={cn(
        'flex h-6 shrink-0 items-center border-t border-border px-6 text-[11px] text-muted-foreground md:px-8',
        className,
      )}
    >
      {children ?? (
        <>
          Powered by&nbsp;
          <a
            href="https://curvenote.com"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-foreground no-underline hover:underline"
          >
            Curvenote
          </a>
        </>
      )}
    </footer>
  );
}
