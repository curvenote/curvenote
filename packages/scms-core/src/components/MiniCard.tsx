import { cn } from '../utils/cn.js';
import type { ReactNode } from 'react';

export interface MiniCardProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  indicator?: ReactNode;
  actions?: ReactNode;
  className?: string;
  lift?: boolean;
  children?: ReactNode;
}

export function MiniCard({
  title,
  subtitle,
  indicator,
  actions,
  className,
  lift = false,
  children,
}: MiniCardProps) {
  return (
    <div
      className={cn(
        'group flex items-center justify-between gap-4 rounded-lg border p-4',
        'bg-muted/50',
        lift && 'shadow-[0px_1px_2px_0px_rgba(68,64,60,0.24),0px_1px_3px_0px_rgba(68,64,60,0.12)]',
        className,
      )}
    >
      {children || (
        <>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <div className="font-medium truncate">{title}</div>
              {indicator && <div>{indicator}</div>}
            </div>
            {subtitle && <div className="text-sm truncate text-muted-foreground">{subtitle}</div>}
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </>
      )}
    </div>
  );
}
