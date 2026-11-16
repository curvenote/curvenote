import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../utils/index.js';
import { StatusIcon } from './StatusIcon.js';

function passedCount(count: number): string {
  if (count === 1) {
    return '1 check passed';
  }
  return `${count} checks passed`;
}

function toggleLabel(open: boolean): string {
  if (open) {
    return 'Hide';
  }
  return 'Show';
}

type ChecksSummaryProps = {
  count: number;
  children: ReactNode;
};

export function ChecksSummary({ count, children }: ChecksSummaryProps) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex gap-2 items-center self-start px-3 py-2 text-sm rounded-md border hover:bg-accent"
      >
        <StatusIcon passed label="Passed" />
        <span className="font-medium">{passedCount(count)}</span>
        <span className="text-muted-foreground">{toggleLabel(open)}</span>
        <ChevronDown className={cn('w-4 h-4', open && 'rotate-180')} aria-hidden />
      </button>
      {open && children}
    </div>
  );
}
