import * as React from 'react';
import { XIcon } from 'lucide-react';
import { cn } from './lib/utils.js';

/*
 * A chip: a filter that is on, shown at the
 * top of the Filter panel, with an × to take it off. 24px high, on the page's color with a 1px edge, the label
 * in 12px medium, and the × in a 16px button that takes the hover wash.
 *
 *   <Chip onRemove={() => remove('Sam Rivera')}>Sam Rivera</Chip>
 */
function Chip({
  className,
  children,
  onRemove,
  removeLabel,
  ...props
}: React.ComponentProps<'span'> & {
  /** Take the filter off. Without it, the chip has no ×. */
  onRemove?: () => void;
  /** What the × says to a screen reader: "Remove Sam Rivera" by default. */
  removeLabel?: string;
}) {
  const label = typeof children === 'string' ? children : undefined;
  return (
    <span
      data-slot="chip"
      className={cn(
        'inline-flex h-6 max-w-full shrink-0 items-center gap-1 rounded-xs border bg-background ps-2 text-xs leading-[18px] font-medium text-foreground',
        onRemove ? 'pe-1' : 'pe-2',
        className,
      )}
      {...props}
    >
      <span className="truncate">{children}</span>
      {onRemove && (
        <button
          type="button"
          data-slot="chip-remove"
          onClick={onRemove}
          aria-label={removeLabel ?? (label ? `Remove ${label}` : 'Remove')}
          className="inline-flex size-4 shrink-0 items-center justify-center rounded-xs text-muted-foreground outline-none hover:bg-hover hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <XIcon className="size-3" />
        </button>
      )}
    </span>
  );
}

export { Chip };
