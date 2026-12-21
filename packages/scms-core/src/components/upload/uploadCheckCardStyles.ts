import { cn } from '../../utils/cn.js';

/** Upload checks section: one column on narrow viewports, two from `sm` up. */
export const UPLOAD_CHECKS_GRID_CLASS = cn('grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2');

/** Selected / unselected card chrome aligned with wizard option cards. */
export function uploadCheckCardClassName({
  enabled,
  disabled,
  invalid,
  warning,
  busy,
}: {
  enabled: boolean;
  disabled?: boolean;
  invalid?: boolean;
  warning?: boolean;
  busy?: boolean;
}) {
  return cn(
    'flex h-full flex-col p-0 transition-all duration-100 border bg-card',
    !disabled && !busy && !invalid && !warning && 'hover:border-muted-foreground/50',
    enabled &&
      !invalid &&
      !warning &&
      'cursor-pointer border-success-line bg-success-tint hover:border-success-line',
    warning && 'cursor-pointer border-warning-line bg-warning-tint hover:border-warning-line',
    enabled &&
      invalid &&
      'cursor-pointer border-destructive-line bg-destructive-tint hover:border-destructive-line',
    disabled && 'cursor-not-allowed opacity-60',
    busy && 'opacity-70 pointer-events-none',
  );
}
