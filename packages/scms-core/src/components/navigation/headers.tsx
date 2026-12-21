import { Fragment, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Tooltip, TooltipContent, TooltipTrigger } from '@curvenote/design/tooltip';
import { cn } from '../../utils/cn.js';
import { useCollapsed } from './useCollapsed.js';

/*
 * Headers for a side menu's `header`: what the menu is about, under its title. A site's and a
 * work's; pass your own node for anything else. Each shows only its picture while the menu is
 * collapsed to icons.
 */

const MAX_AUTHORS = 3;

/** The label as a tooltip, while the menu is collapsed to icons. */
function Tip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

/** A square picture, or the name's first letter on a color when there's none. */
function Mark({
  src,
  name,
  size,
  className,
}: {
  src?: string | null;
  name: string;
  size: string;
  className?: string;
}) {
  const [image, loads] = useLoads(src);
  if (image) {
    return (
      <img
        src={image}
        alt=""
        {...loads}
        className={cn('shrink-0 rounded-md object-cover', size, className)}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md bg-sidebar-primary font-semibold text-sidebar-primary-foreground',
        size,
        className,
      )}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/**
 * `src` until it fails to load (a 404, say), then nothing, so the fallback shows instead. Spread
 * the props on the `<img>`: the ref catches an image that failed before the page hydrated.
 */
function useLoads(src?: string | null) {
  const [failed, setFailed] = useState<string | null>(null);
  const onError = () => setFailed(src ?? null);
  const ref = (img: HTMLImageElement | null) => {
    if (img?.complete) {
      img.decode().catch(onError);
    }
  };
  return [src && src !== failed ? src : undefined, { onError, ref }] as const;
}

function Frame({ collapsed, children }: { collapsed: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'border-b border-sidebar-border',
        collapsed ? 'flex justify-center py-2' : 'flex items-center gap-3 px-3 pb-3',
      )}
    >
      {children}
    </div>
  );
}

export interface SiteHeaderProps {
  name: string;
  /** The public site: shown without its `https://`, and opened in a new tab. */
  url: string;
  /** Its logo; the name's first letter without one. */
  logo?: string | null;
}

/** A site's logo, name and address, linking to the site. */
export function SiteHeader({ name, url, logo }: SiteHeaderProps) {
  const collapsed = useCollapsed();
  const host = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const label = `Visit ${name} at ${host}`;
  if (collapsed) {
    return (
      <Frame collapsed>
        <Tip label={label}>
          <a href={url} target="_blank" rel="noreferrer" aria-label={label}>
            <Mark src={logo} name={name} size={cn('size-8 text-sm')} />
          </a>
        </Tip>
      </Frame>
    );
  }
  return (
    <Frame collapsed={false}>
      <Mark src={logo} name={name} size={cn('size-10 text-lg')} />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-semibold" title={name}>
          {name}
        </p>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          title={label}
          className="block truncate text-xs text-muted-foreground no-underline hover:text-foreground hover:underline"
        >
          {host}
        </a>
      </div>
    </Frame>
  );
}

export interface WorkHeaderProps {
  title: string;
  authors: string[];
  /** A picture of the work: its first figure, say. */
  thumbnail?: string | null;
  /** Where the title goes. */
  to?: string;
  /**
   * Where it was submitted: the site's logo on the thumbnail's top left. Hovering it puts the
   * site and the submission's `details` (status, kind, date…) in the thumbnail's place.
   */
  site?: SubmittedTo;
}

export interface SubmittedTo {
  name: string;
  logo?: string | null;
  /** The public site. */
  url?: string;
  details?: { label: string; value: ReactNode }[];
}

/** The site a work was submitted to: its logo, which shows {@link SiteInfo} while hovered. */
function SiteMark({
  site,
  onShow,
  className,
}: {
  site: SubmittedTo;
  onShow: (show: boolean) => void;
  className?: string;
}) {
  return (
    <span
      tabIndex={0}
      aria-label={`Submitted to ${site.name}`}
      onMouseEnter={() => onShow(true)}
      onFocus={() => onShow(true)}
      onBlur={() => onShow(false)}
      className={cn(
        'block cursor-default rounded-md border-2 border-sidebar bg-sidebar',
        className,
      )}
    >
      <Mark src={site.logo} name={site.name} size={cn('size-8 text-sm')} />
    </span>
  );
}

/** About the site a work was submitted to, in the thumbnail's place. */
function SiteInfo({ site, className }: { site: SubmittedTo; className?: string }) {
  const host = site.url?.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return (
    <div className={cn('bg-muted px-3 pt-2.5 pb-3 text-xs', className)}>
      <div className="min-w-0 pl-10">
        <p className="text-[11px] text-muted-foreground">Submitted to</p>
        <p className="truncate text-sm font-semibold">{site.name}</p>
        {host && (
          <a
            href={site.url}
            target="_blank"
            rel="noreferrer"
            className="block truncate text-muted-foreground no-underline hover:text-foreground hover:underline"
          >
            {host}
          </a>
        )}
      </div>
      {site.details?.length ? (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-t border-border pt-2">
          {site.details.map((d) => (
            <Fragment key={d.label}>
              <dt className="text-muted-foreground">{d.label}</dt>
              <dd className="truncate">{d.value}</dd>
            </Fragment>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

/**
 * A work's thumbnail across the whole menu, and under it the title (up to two lines) and
 * authors (the first few, then a count).
 */
export function WorkHeader({ title, authors, thumbnail, to, site }: WorkHeaderProps) {
  const collapsed = useCollapsed();
  const [image, imageLoads] = useLoads(thumbnail);
  // Hovering the site's logo swaps the thumbnail for what the site knows about it.
  const [showSite, setShowSite] = useState(false);
  const named = authors.slice(0, MAX_AUTHORS).join(', ');
  const more = authors.length - MAX_AUTHORS;
  const byline = more > 0 ? `${named} + ${more} more` : named;
  if (collapsed) {
    return (
      <Frame collapsed>
        <Tip label={title}>
          <span className="relative">
            <Mark
              src={thumbnail}
              name={title}
              size={cn('size-8 text-sm')}
              className="border border-sidebar-border"
            />
          </span>
        </Tip>
      </Frame>
    );
  }
  const heading = (
    <p className="line-clamp-2 text-sm leading-snug font-semibold" title={title}>
      {title}
    </p>
  );
  return (
    <div className="border-b border-sidebar-border">
      {image && (
        <div className="relative" onMouseLeave={() => setShowSite(false)}>
          {site && showSite ? (
            <SiteInfo
              site={site}
              className="aspect-video w-full overflow-hidden border-b border-sidebar-border"
            />
          ) : (
            <img
              src={image}
              alt=""
              {...imageLoads}
              className="block aspect-video w-full border-b border-sidebar-border object-cover"
            />
          )}
          {site && <SiteMark site={site} onShow={setShowSite} className="absolute top-2 left-2" />}
        </div>
      )}
      <div className="px-3 py-2.5">
        {!image && site && (
          <div className="mb-1.5" onMouseLeave={() => setShowSite(false)}>
            <div className="flex items-center gap-2">
              <SiteMark site={site} onShow={setShowSite} />
            </div>
            {showSite && <SiteInfo site={site} className="mt-1.5" />}
          </div>
        )}
        {to ? (
          <Link to={to} className="text-sidebar-foreground no-underline hover:underline">
            {heading}
          </Link>
        ) : (
          heading
        )}
        <p className="mt-0.5 truncate text-xs text-muted-foreground" title={authors.join(', ')}>
          {byline}
        </p>
      </div>
    </div>
  );
}
