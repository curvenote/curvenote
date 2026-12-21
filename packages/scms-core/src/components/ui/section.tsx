import { useId, type ReactNode } from 'react';
import { cn } from '../../utils/cn.js';
import { Badge } from '@curvenote/design/badge';
import { Card } from './card.js';
import { Label } from '@curvenote/design/label';

/** A card's title row: its heading, one line about it, and an optional action on the right. */
export function SectionHead({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex gap-4 justify-between items-start px-5 py-4 border-b">
      <div className="min-w-0">
        <h2 className="text-base font-semibold">{title}</h2>
        {children && <p className="mt-0.5 text-sm text-muted-foreground">{children}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/** A labeled input with its hint or error underneath, and an optional character count. */
export function Field({
  label,
  hint,
  error,
  count,
  className,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  count?: [number, number];
  className?: string;
  children: (id: string, describedBy: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex justify-between items-baseline">
        <Label htmlFor={id} className="text-foreground">
          {label}
        </Label>
        {count && (
          <span
            className={cn(
              'text-[11px] text-muted-foreground tabular-nums',
              count[0] >= count[1] && 'text-amber-700 dark:text-amber-400',
            )}
          >
            {count[0]}/{count[1]}
          </span>
        )}
      </div>
      {children(id, `${id}-help`)}
      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        {error ? <span className="text-destructive">{error}</span> : hint}
      </p>
    </div>
  );
}

/** A small label beside a name: "Primary sign-in", "Confirmed". */
export function Tag({ tone, children }: { tone: 'primary' | 'outline'; children: ReactNode }) {
  return <Badge variant={tone === 'primary' ? 'purple' : 'outline'}>{children}</Badge>;
}

/** The cards on the settings pages and the pages built like them: the SCMS card, with its sections edge to edge. */
export function Section({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { id?: string }) {
  return <Card className={cn('overflow-hidden gap-0 p-0 shadow-xs', className)} {...props} />;
}
