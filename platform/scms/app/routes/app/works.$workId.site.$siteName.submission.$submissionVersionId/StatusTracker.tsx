import { Fragment } from 'react';
import { cn, formatDate } from '@curvenote/scms-core';
import { Check, X } from 'lucide-react';
import type { StatusTrackerStop } from './statusTrackerStops';

function stopCaption(stop: StatusTrackerStop): string {
  if (stop.state === 'upcoming') return 'Not yet';
  if (!stop.date) return '';
  const date = formatDate(stop.date);
  return stop.state === 'current' ? `Since ${date}` : date;
}

export function StatusTracker({ stops }: { stops: StatusTrackerStop[] }) {
  return (
    <ol className="flex flex-col w-full sm:flex-row sm:items-start" aria-label="Submission status">
      {stops.map((stop, index) => (
        <Fragment key={stop.key}>
          {index > 0 && (
            <li
              aria-hidden
              className={cn(
                'my-1 ml-[11px] w-0.5 h-4 sm:flex-1 sm:mx-4 sm:my-0 sm:mt-3 sm:w-auto sm:h-0.5',
                stop.state === 'upcoming' ? 'bg-border' : 'bg-foreground',
              )}
            />
          )}
          <li className="flex gap-3 items-center sm:flex-col sm:gap-1 sm:text-center sm:shrink-0 sm:min-w-24">
            <span
              className={cn(
                'flex justify-center items-center w-6 h-6 rounded-full border-2 shrink-0',
                stop.state === 'done' && 'bg-foreground border-foreground text-background',
                stop.state === 'current' && 'border-primary',
                stop.state === 'error' && 'bg-destructive border-destructive text-background',
                stop.state === 'upcoming' && 'border-border',
              )}
              aria-current={stop.state === 'current' ? 'step' : undefined}
            >
              {stop.state === 'done' && <Check className="w-3.5 h-3.5" aria-hidden />}
              {stop.state === 'error' && <X className="w-3.5 h-3.5" aria-hidden />}
              {stop.state === 'current' && <span className="w-2.5 h-2.5 rounded-full bg-primary" />}
            </span>
            <span className="flex flex-wrap gap-x-2 items-baseline sm:flex-col sm:gap-1 sm:items-center">
              <span
                className={cn(
                  'text-sm font-medium',
                  stop.state === 'current' && 'text-primary',
                  stop.state === 'error' && 'text-destructive',
                )}
              >
                {stop.label}
              </span>
              <span className="text-xs text-muted-foreground">{stopCaption(stop)}</span>
            </span>
          </li>
        </Fragment>
      ))}
    </ol>
  );
}
