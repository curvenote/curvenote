import { cn } from '../../utils/index.js';

export interface StatusBarProps {
  children?: React.ReactNode;
  className?: string;
  /** Kept for callers; the bar spans the page column it's in. */
  hasSecondaryNav?: boolean;
}

export function StatusBar({ children, className }: StatusBarProps) {
  return (
    <div
      data-name="status-bar"
      className={cn(
        'sticky bottom-0 z-10',
        'h-7 shrink-0 px-2 xl:px-3',
        // On a narrow screen what doesn't fit is cut off, rather than widening the page.
        'overflow-hidden whitespace-nowrap',
        'bg-background',
        'border-t',
        'flex items-center justify-end',
        'text-xs text-muted-foreground',
        className,
      )}
    >
      {children}
    </div>
  );
}
