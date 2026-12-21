import { Fragment, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from './cn.js';
import { Tip, useSideNav } from './side-nav.js';

/**
 * Headers for a {@link SideNav}'s `header`: what the menu is about, under its title. Two
 * ready-made ones, a site's and a work's; pass your own node for anything else. Each reads
 * whether the menu is folded, and shows only its picture then.
 */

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
  return image ? (
    <img src={image} alt="" {...loads} className={cn('shrink-0 object-cover', size, className)} />
  ) : (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center bg-(--side-nav-accent) font-semibold text-white',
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
    if (img?.complete) img.decode().catch(onError);
  };
  return [src && src !== failed ? src : undefined, { onError, ref }] as const;
}

/** The shell around a header: a row under the menu's title, with a line under it. */
function Frame({ folded, children }: { folded: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'border-b border-border',
        folded ? 'flex justify-center py-2' : 'flex items-center gap-3 px-3 pb-3',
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
  const { folded } = useSideNav();
  const host = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const label = `Visit ${name} at ${host}`;
  if (folded) {
    return (
      <Frame folded>
        <Tip label={label}>
          <a href={url} target="_blank" rel="noreferrer" aria-label={label}>
            <Mark src={logo} name={name} size="size-8 text-sm" />
          </a>
        </Tip>
      </Frame>
    );
  }
  return (
    <Frame folded={false}>
      <Mark src={logo} name={name} size="size-10 text-lg" />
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
  /** How many authors to name before "+ n more". */
  maxAuthors?: number;
  /** The version you're viewing: a "v2" badge on the thumbnail, explained on hover. */
  version?: string | number;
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
        'block cursor-default border-2 border-[var(--sidebar,var(--background))] bg-[var(--sidebar,var(--background))]',
        className,
      )}
    >
      <Mark src={site.logo} name={site.name} size="size-8 text-sm" />
    </span>
  );
}

/** About the site a work was submitted to, in the thumbnail's place. */
function SiteInfo({ site, className }: { site: SubmittedTo; className?: string }) {
  const host = site.url?.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return (
    <div className={cn('bg-muted px-3 pt-2.5 pb-3 text-xs', className)}>
      {/* Beside the logo, which stays in its corner. */}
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
export function WorkHeader({
  title,
  authors,
  thumbnail,
  to,
  maxAuthors = 3,
  version,
  site,
}: WorkHeaderProps) {
  const { folded } = useSideNav();
  const [image, imageLoads] = useLoads(thumbnail);
  // Hovering the site's logo swaps the thumbnail for what the site knows about it.
  const [showSite, setShowSite] = useState(false);
  const n = version == null ? null : String(version).replace(/^v/i, '');
  const v = n && `v${n}`;
  const viewing = n && `You’re viewing version ${n} of this work`;
  const badge = (className?: string) =>
    v && (
      <Tip label={viewing!}>
        <span
          tabIndex={0}
          className={cn(
            'bg-(--side-nav-accent) px-1.5 py-px text-[11px] font-semibold text-white',
            className,
          )}
        >
          {v}
        </span>
      </Tip>
    );
  const named = authors.slice(0, maxAuthors).join(', ');
  const more = authors.length - maxAuthors;
  const byline = more > 0 ? `${named} + ${more} more` : named;
  if (folded) {
    return (
      <Frame folded>
        <Tip label={viewing ? `${title}: version ${n}` : title}>
          <span className="relative">
            <Mark
              src={thumbnail}
              name={title}
              size="size-8 text-sm"
              className="border border-border"
            />
            {v && (
              <span className="absolute -right-1.5 -bottom-1.5 bg-(--side-nav-accent) px-0.5 text-[9px] leading-tight font-semibold text-white">
                {v}
              </span>
            )}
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
    <div className="border-b border-border">
      {/* The whole width of the menu, edge to edge. */}
      {image && (
        <div className="relative" onMouseLeave={() => setShowSite(false)}>
          {site && showSite ? (
            <SiteInfo
              site={site}
              className="aspect-video w-full overflow-hidden border-b border-border"
            />
          ) : (
            <img
              src={image}
              alt=""
              {...imageLoads}
              className="block aspect-video w-full border-b border-border object-cover"
            />
          )}
          {site && <SiteMark site={site} onShow={setShowSite} className="absolute top-2 left-2" />}
          {badge('absolute right-2 bottom-2')}
        </div>
      )}
      <div className="px-3 py-2.5">
        {!image && (site || v) && (
          <div className="mb-1.5" onMouseLeave={() => setShowSite(false)}>
            <div className="flex items-center gap-2">
              {site && <SiteMark site={site} onShow={setShowSite} />}
              {badge()}
            </div>
            {site && showSite && <SiteInfo site={site} className="mt-1.5" />}
          </div>
        )}
        {to ? (
          <Link to={to} className="text-foreground no-underline hover:underline">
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
