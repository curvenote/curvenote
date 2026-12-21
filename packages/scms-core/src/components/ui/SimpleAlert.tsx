import { Info, AlertTriangle, AlertCircle, CheckCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@curvenote/design/alert';
import { cn } from '../../utils/cn.js';

export interface AlertProps {
  type: 'info' | 'success' | 'warning' | 'error' | 'neutral';
  message: string | React.ReactNode;
  action?: React.ReactNode;
  size?: 'normal' | 'compact';
  numbered?: number;
  className?: string;
}

/** Each SCMS alert type, as the library's alert variant and its icon. */
const types = {
  info: { variant: 'info', icon: Info },
  success: { variant: 'success', icon: CheckCircle },
  warning: { variant: 'warning', icon: AlertTriangle },
  error: { variant: 'destructive', icon: AlertCircle },
  neutral: { variant: 'default', icon: Info },
} as const;

/**
 * The SCMS's one-call alert, built from the library's `Alert`: an icon (or a step number), the
 * message, and an optional action at the end of the line, outside the message so the
 * description's link styles don't reach its button. `compact` is the library's size;
 * `normal` adds room around it.
 */
export function SimpleAlert({
  type,
  message,
  action,
  size = 'normal',
  numbered,
  className,
}: AlertProps) {
  const { variant, icon: Icon } = types[type];

  return (
    <Alert
      variant={variant}
      className={cn(
        size === 'normal' && 'px-4 py-3',
        numbered !== undefined && 'grid-cols-[auto_1fr] gap-x-2',
        className,
      )}
      role={type === 'error' ? 'alert' : 'status'}
      aria-live={type === 'error' ? 'assertive' : 'polite'}
    >
      {numbered !== undefined ? (
        <span className="flex justify-center items-center text-xs font-semibold rounded-full border-2 border-current size-5">
          {numbered}
        </span>
      ) : (
        <Icon aria-hidden="true" />
      )}
      {action ? (
        <div className="flex flex-wrap gap-3 justify-between items-center">
          <AlertDescription className="text-foreground">{message}</AlertDescription>
          <div>{action}</div>
        </div>
      ) : (
        <AlertDescription className="text-foreground">{message}</AlertDescription>
      )}
    </Alert>
  );
}
