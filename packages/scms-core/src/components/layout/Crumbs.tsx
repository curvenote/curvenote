import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '../../utils/cn.js';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@curvenote/design/breadcrumb';

export interface Crumb {
  label: string;
  to?: string;
}

/** Narrower than this, the middle crumbs fold away whatever their length. */
const SMALL = '(max-width: 767px)';

/**
 * Breadcrumbs for the page's bar ({@link PageBar}), on one line: each a link but the last, the
 * page you're on. A long label stops at a width with an ellipsis (the whole of it on
 * hover). When they don't all fit, or the screen is small, the middle ones fold into "…":
 * click it and they're all there, scrolling sideways, ending at the page you're on.
 */
export function Crumbs({ items }: { items: Crumb[] }) {
  const box = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLOListElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [tooLong, setTooLong] = useState(false);
  const [small, setSmall] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const key = items.map((c) => c.label).join('\u0000');

  // A new trail starts folded again.
  const [trail, setTrail] = useState(key);
  if (trail !== key) {
    setTrail(key);
    setExpanded(false);
  }

  // Would they all fit? Measured on a hidden copy of the whole trail, so the answer doesn't
  // depend on whether it's folded now.
  useLayoutEffect(() => {
    const el = box.current;
    const all = measure.current;
    if (!el || !all) {
      return;
    }
    const check = () => setTooLong(all.offsetWidth > el.clientWidth + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [key]);

  useEffect(() => {
    const media = window.matchMedia(SMALL);
    const update = () => setSmall(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  // Opened: show the end of the trail, the page you're on.
  useLayoutEffect(() => {
    if (expanded && list.current) {
      list.current.scrollLeft = list.current.scrollWidth;
    }
  }, [expanded]);

  // Keep the first and the last two; fold what's between.
  const foldable = items.length > 3;
  const folded = foldable && !expanded && (tooLong || small);
  const shown: (Crumb | 'more')[] = folded ? [items[0]!, 'more', ...items.slice(-2)] : items;
  const last = items.length - 1;

  return (
    <Breadcrumb className="relative min-w-0">
      <div ref={box} className="min-w-0">
        <BreadcrumbList
          ref={list}
          className={cn(
            'flex-nowrap gap-1 whitespace-nowrap sm:gap-1.5',
            expanded ? 'overflow-x-auto [scrollbar-width:none]' : 'overflow-hidden',
          )}
        >
          {shown.map((crumb, i) => (
            <Fragment key={crumb === 'more' ? 'more' : `${crumb.label}-${i}`}>
              {crumb === 'more' ? (
                <BreadcrumbItem className="shrink-0">
                  <button
                    type="button"
                    onClick={() => setExpanded(true)}
                    aria-label={`Show all ${items.length} breadcrumbs`}
                    title="Show all"
                    className="flex h-6 w-7 items-center justify-center hover:bg-muted hover:text-foreground"
                  >
                    <MoreHorizontal className="size-4" />
                  </button>
                </BreadcrumbItem>
              ) : (
                <Item crumb={crumb} current={crumb === items[last]} squeeze={!expanded} />
              )}
              {i < shown.length - 1 && <BreadcrumbSeparator className="shrink-0" />}
            </Fragment>
          ))}
        </BreadcrumbList>
      </div>
      {/* The whole trail, unseen, to measure. */}
      {/* Clipped to nothing, so it never widens the page. */}
      <div
        aria-hidden
        className="pointer-events-none invisible absolute inset-x-0 top-0 h-0 overflow-hidden"
      >
        <BreadcrumbList
          ref={measure}
          className="w-max flex-nowrap gap-1 whitespace-nowrap sm:gap-1.5"
        >
          {items.map((crumb, i) => (
            <Fragment key={i}>
              <Item crumb={crumb} current={i === last} squeeze={false} />
              {i < last && <BreadcrumbSeparator className="shrink-0" />}
            </Fragment>
          ))}
        </BreadcrumbList>
      </div>
    </Breadcrumb>
  );
}

/**
 * One crumb, cut at a width with an ellipsis. Until opened, crumbs may shrink further still
 * when even those don't fit, the page you're on last of all. Opened, they keep their widths and scroll.
 */
function Item({ crumb, current, squeeze }: { crumb: Crumb; current: boolean; squeeze: boolean }) {
  const { label, to } = crumb;
  const text = cn('min-w-0 truncate', current ? 'max-w-[20rem]' : 'max-w-[14rem]');
  return (
    <BreadcrumbItem
      className={cn('min-w-0', squeeze ? (current ? 'shrink' : 'min-w-8 shrink-[4]') : 'shrink-0')}
    >
      {!current && to ? (
        <BreadcrumbLink asChild>
          <Link to={to} className={cn(text, 'no-underline')} title={label}>
            {label}
          </Link>
        </BreadcrumbLink>
      ) : (
        <BreadcrumbPage className={text} title={label}>
          {label}
        </BreadcrumbPage>
      )}
    </BreadcrumbItem>
  );
}
