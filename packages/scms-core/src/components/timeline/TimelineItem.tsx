import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../utils/cn.js';

/** Props for a plain timeline row: icon, message, date. No expand, no pill. */
export type TimelineItemPlainProps = {
  icon: ReactNode;
  /** Main text; can include inline user/entity chips */
  message: ReactNode;
  /** Formatted date string (e.g. "2 days ago") */
  date: ReactNode;
  /** Optional trailing content (e.g. kebab menu) */
  trailing?: ReactNode;
  /** When true, icon and message use muted foreground (e.g. activity audit rows). */
  muted?: boolean;
  className?: string;
};

/**
 * Plain timeline item: icon, message, date. Non-interactive.
 */
export function TimelineItemPlain({
  icon,
  message,
  date,
  trailing,
  muted = false,
  className,
}: TimelineItemPlainProps) {
  const foregroundClass = cn(muted ? 'text-muted-foreground' : 'text-foreground');

  return (
    <div
      className={cn(
        'flex gap-3 items-center px-4 py-3 transition-colors bg-card text-card-foreground hover:bg-muted/50',
        className,
      )}
    >
      <div
        className={cn(
          'flex size-4 shrink-0 items-center justify-center [&>svg]:size-4',
          foregroundClass,
        )}
      >
        {icon}
      </div>
      <div className="flex flex-col flex-1 gap-1 items-start min-w-0 sm:flex-row sm:gap-2 sm:items-center">
        <div
          className={cn(
            'flex flex-1 items-center min-w-0 text-sm leading-snug sm:leading-none',
            foregroundClass,
          )}
        >
          {message}
        </div>
        <div className="flex items-center text-xs leading-none shrink-0 text-muted-foreground">
          {date}
        </div>
      </div>
      {trailing != null && <div className="flex items-center shrink-0">{trailing}</div>}
    </div>
  );
}

/** Pill shown on the right of an expandable item (optional) */
export type TimelineItemPillProps = {
  label: ReactNode;
  onClick?: () => void;
  /** Optional variant for styling */
  variant?: 'default' | 'success' | 'warning' | 'error';
};

/**
 * Small pill/badge for timeline item (e.g. "All clear", "2 problems").
 */
export function TimelineItemPill({ label, onClick, variant = 'default' }: TimelineItemPillProps) {
  const isButton = onClick != null;
  const base =
    'shrink-0 inline-flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wide rounded-[2px] px-1.5 py-0.5 min-w-[80px]';
  const variantClass = cn(
    variant === 'success'
      ? 'text-teal-700 border border-teal-700 hover:bg-teal-50 dark:text-teal-400 dark:border-teal-400 dark:hover:bg-teal-950/40'
      : variant === 'warning'
        ? 'text-amber-700 border border-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:border-amber-400 dark:hover:bg-amber-950/30'
        : variant === 'error'
          ? 'text-red-700 border border-red-700 hover:bg-red-50 dark:text-red-400 dark:border-red-400 dark:hover:bg-red-950/30'
          : 'text-foreground border border-border hover:bg-muted/50',
  );
  const className = cn(base, variantClass, isButton && 'cursor-pointer');

  if (isButton) {
    return (
      <button type="button" onClick={onClick} className={className} title="View details">
        {label}
      </button>
    );
  }
  return <span className={className}>{label}</span>;
}

/** Props for an expandable timeline row: same as plain + optional pill + tray content slot */
export type TimelineItemExpandableProps = {
  icon: ReactNode;
  message: ReactNode;
  date: ReactNode;
  /** Optional pill on the right (before chevron) */
  pill?: ReactNode;
  /** Optional trailing content (e.g. kebab menu) before pill/chevron */
  trailing?: ReactNode;
  /** Content rendered in the expandable tray below the row */
  children?: ReactNode;
  className?: string;
  /** Initial open state (uncontrolled). E.g. expand latest check run on work details load. */
  defaultExpanded?: boolean;
};

/**
 * Expandable timeline item: row with optional pill and chevron; when expanded, renders children below.
 * Caller supplies tray content; we do not implement controls inside the tray.
 */
export function TimelineItemExpandable({
  icon,
  message,
  date,
  pill,
  trailing,
  children,
  className,
  defaultExpanded = false,
}: TimelineItemExpandableProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const hasTray = children != null;

  return (
    <div>
      <div
        onClick={hasTray ? () => setExpanded((e) => !e) : undefined}
        className={cn(
          'flex items-center gap-3 px-4 py-3 bg-card text-card-foreground hover:bg-muted/50 transition-colors',
          hasTray && 'cursor-pointer',
          className,
        )}
      >
        {icon != null ? (
          <div className="flex size-4 shrink-0 items-center justify-center text-foreground [&>svg]:size-4">
            {icon}
          </div>
        ) : null}
        <div className="flex flex-col flex-1 gap-1 items-start min-w-0 sm:flex-row sm:gap-2 sm:items-center">
          <div className="flex flex-1 items-center min-w-0 text-sm leading-snug sm:leading-none text-foreground">
            {message}
          </div>
          {date != null ? (
            <div className="flex items-center text-xs leading-none shrink-0 text-muted-foreground">
              {date}
            </div>
          ) : null}
        </div>
        {trailing != null && (
          <div className="flex items-center shrink-0" onClick={(e) => e.stopPropagation()}>
            {trailing}
          </div>
        )}
        {pill != null && <div className="flex items-center shrink-0">{pill}</div>}
        {hasTray && (
          <span className="flex justify-center items-center size-4 shrink-0">
            <ChevronDown
              className={cn(
                'size-4 text-muted-foreground transition-transform',
                expanded && 'rotate-180',
              )}
              aria-hidden
            />
          </span>
        )}
      </div>
      {hasTray && expanded && (
        <div className="px-4 py-4 border-t bg-muted/30 text-card-foreground border-border">
          {children}
        </div>
      )}
    </div>
  );
}
