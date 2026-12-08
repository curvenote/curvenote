import { Fragment } from 'react';
import { cn, formatDate } from '@curvenote/scms-core';
import { Check, TriangleAlert, X } from 'lucide-react';
import type { StatusTrackerStop } from './statusTrackerStops';

function dateCaption(stop: StatusTrackerStop): string {
  if (!stop.date) {
    return '';
  }
  const date = formatDate(stop.date);
  return stop.state === 'current' || stop.state === 'paused' ? `Since ${date}` : date;
}

function stopCaption(stop: StatusTrackerStop): string {
  return [stop.subStatus, dateCaption(stop)].filter(Boolean).join(' · ');
}

function lineColor(reached: StatusTrackerStop): string {
  return reached.state === 'upcoming' ? 'bg-border' : 'bg-foreground';
}

export function StatusTracker({ stops }: { stops: StatusTrackerStop[] }) {
  return (
    <ol className="flex flex-col w-full sm:flex-row sm:items-start" aria-label="Submission status">
      {stops.map((stop, index) => (
        <Fragment key={stop.key}>
          {index > 0 && (
            <li aria-hidden className={cn('my-1 ml-[11px] w-0.5 h-4 sm:hidden', lineColor(stop))} />
          )}
          <li className="flex relative gap-3 items-center sm:flex-col sm:flex-1 sm:gap-1 sm:text-center sm:basis-0">
            {index < stops.length - 1 && (
              <span
                aria-hidden
                className={cn(
                  'hidden absolute top-3 h-0.5 sm:block left-[calc(50%+1.75rem)] right-[calc(1.75rem-50%)]',
                  lineColor(stops[index + 1]),
                )}
              />
            )}
            <span
              className={cn(
                'flex justify-center items-center w-6 h-6 rounded-full border-2 shrink-0',
                stop.state === 'done' && 'bg-foreground border-foreground text-background',
                stop.state === 'current' && 'border-primary',
                stop.state === 'error' && 'bg-destructive border-destructive text-background',
                stop.state === 'warning' && 'bg-warning border-warning text-background',
                stop.state === 'paused' && 'border-warning',
                stop.state === 'upcoming' && 'border-border',
              )}
              aria-current={
                stop.state === 'current' || stop.state === 'paused' ? 'step' : undefined
              }
            >
              {stop.state === 'done' && <Check className="w-3.5 h-3.5" aria-hidden />}
              {stop.state === 'error' && <X className="w-3.5 h-3.5" aria-hidden />}
              {stop.state === 'warning' && <TriangleAlert className="w-3.5 h-3.5" aria-hidden />}
              {stop.state === 'current' && <span className="w-2.5 h-2.5 rounded-full bg-primary" />}
              {stop.state === 'paused' && <span className="w-2.5 h-2.5 rounded-full bg-warning" />}
            </span>
            <span className="flex flex-wrap gap-x-2 items-baseline sm:flex-col sm:gap-1 sm:items-center">
              <span
                className={cn(
                  'text-sm font-medium',
                  stop.state === 'current' && 'text-primary',
                  stop.state === 'error' && 'text-destructive',
                  (stop.state === 'warning' || stop.state === 'paused') && 'text-warning',
                  stop.state === 'upcoming' && 'text-muted-foreground',
                )}
              >
                {stop.label}
              </span>
              {stopCaption(stop) && (
                <span className="text-xs text-muted-foreground">{stopCaption(stop)}</span>
              )}
            </span>
          </li>
        </Fragment>
      ))}
    </ol>
  );
}
