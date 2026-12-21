import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { cn } from '../../utils/cn.js';

/**
 * The bar stuck to the top of the page, with its breadcrumbs (its children); once the page's
 * title (its first `h1`) has scrolled up under it, the title joins them. It watches the window.
 */
export function PageBar({
  children,
  titleClassName,
  followTitle = true,
  className,
  innerClassName,
}: {
  /** The breadcrumbs, say. */
  children: ReactNode;
  /** How the page's title looks in the bar, to match its heading. */
  titleClassName: string;
  /** Show the title once it's scrolled under; off when the breadcrumbs already end with it. */
  followTitle?: boolean;
  className?: string;
  /** The width and padding of what's in the bar, to line up with the page. */
  innerClassName: string;
}) {
  // Every arrival, a new address or the same one with a new query: the page may be new.
  const { key } = useLocation();
  const bar = useRef<HTMLDivElement>(null);
  /** The page's title, while it's scrolled out of sight. */
  const [title, setTitle] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);

  // Scrolled at all: a line under the bar.
  useEffect(() => {
    const check = () => {
      const top = window.scrollY;
      setScrolled(top > 0);
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    return () => window.removeEventListener('scroll', check);
  }, []);

  // Watch the page's title (its first h1 outside the bar) go under the bar, as the page
  // scrolls. Measured each time rather than through an IntersectionObserver, whose margin
  // (the bar's height) would be fixed at the start, before the page's styles may have arrived.
  useEffect(() => {
    setTitle(null);
    if (!followTitle) {
      return;
    }
    const within = bar.current?.parentElement;
    const h1 = [...(within?.querySelectorAll('h1') ?? [])].find((h) => !bar.current?.contains(h));
    if (!h1) {
      return;
    }
    const text = h1.textContent ?? '';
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
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    // And as the bar or the title change size (the page's styles arriving, say).
    const resized = new ResizeObserver(check);
    if (bar.current) {
      resized.observe(bar.current);
    }
    resized.observe(h1);
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
  }, [key, followTitle]);

  return (
    <div
      ref={bar}
      data-name="page-bar"
      className={cn(
        // Under the phone's bar with the menu button; at the top from md up.
        'sticky top-12 z-20 bg-background/95 backdrop-blur md:top-0',
        scrolled && !title && 'border-b border-border',
        className,
      )}
    >
      <div className={cn('flex min-h-14 flex-col justify-center', innerClassName)}>{children}</div>
      {/* The title hangs below the bar rather than growing it: a taller bar would push
          the page down, bring the title back into view, and take it out again, forever. */}
      {title && (
        <div className="absolute inset-x-0 top-full border-b border-border bg-inherit pb-2 backdrop-blur">
          <div className={cn('flex items-center gap-2', innerClassName)}>
            <p className={cn('min-w-0 truncate leading-tight', titleClassName)}>{title}</p>
          </div>
        </div>
      )}
    </div>
  );
}
