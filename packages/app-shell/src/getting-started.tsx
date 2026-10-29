import { Link } from 'react-router';
import { cn } from './cn.js';
import { Tip, useSideNav } from './side-nav.js';

export interface GettingStartedProps {
  /** How many tasks are done, of how many. */
  done: number;
  total: number;
  /** The next thing to do: "Link your ORCID". */
  next?: string;
  /** Where the list of tasks is. */
  to: string;
  /** "Getting started" unless you say otherwise. */
  title?: string;
  className?: string;
}

/**
 * A box at the foot of a {@link SideNav} while someone is getting set up: how far along they
 * are, and what's next, linking to the list. Folded to icons, it's a small box with the
 * count and a bar, with the rest in a tooltip. Put it in the menu's children; leave it out
 * once everything's done.
 */
export function GettingStarted({
  done,
  total,
  next,
  to,
  title = 'Getting started',
  className,
}: GettingStartedProps) {
  const { folded } = useSideNav();
  const percent = total ? Math.round((done / total) * 100) : 100;
  const bar = (
    <span className="absolute inset-x-0 bottom-0 h-1 bg-muted">
      <span className="block h-full bg-(--side-nav-accent)" style={{ width: `${percent}%` }} />
    </span>
  );

  if (folded) {
    const label = `${title}: ${done} of ${total} done${next ? `. Next: ${next}` : ''}`;
    return (
      <Tip label={label}>
        <Link
          to={to}
          aria-label={label}
          className={cn(
            'relative mx-auto flex size-9 items-center justify-center border border-dashed border-border text-[11px] font-semibold text-foreground no-underline hover:border-foreground',
            className,
          )}
        >
          {done}/{total}
          {bar}
        </Link>
      </Tip>
    );
  }

  return (
    <Link
      to={to}
      className={cn(
        'relative mx-3 block border border-dashed border-border p-3 pb-4 text-xs no-underline hover:border-foreground',
        className,
      )}
    >
      <p className="font-semibold text-foreground">{title}</p>
      <p className="mt-0.5 text-muted-foreground">
        {done} of {total} done.{next && ` Next: ${next}`}
      </p>
      {bar}
    </Link>
  );
}
