import { Check, Info } from 'lucide-react';
import { cn } from '../../utils/index.js';

type StatusIconProps = {
  passed: boolean;
  label: string;
  recommended?: boolean;
  small?: boolean;
};

function sizeClass(small?: boolean): string {
  if (small) {
    return 'w-4 h-4';
  }
  return 'w-5 h-5';
}

export function StatusIcon({ passed, label, recommended, small }: StatusIconProps) {
  if (passed) {
    return (
      <span
        role="img"
        aria-label={label}
        className={cn(
          'flex justify-center items-center text-green-700 bg-green-100 rounded-full dark:bg-green-950 dark:text-green-400 shrink-0',
          sizeClass(small),
        )}
      >
        <Check className="w-3 h-3" aria-hidden />
      </span>
    );
  }
  if (recommended) {
    return (
      <span
        role="img"
        aria-label={label}
        className={cn(
          'flex justify-center items-center text-gray-500 bg-gray-100 rounded-full dark:bg-gray-800 dark:text-gray-400 shrink-0',
          sizeClass(small),
        )}
      >
        <Info className="w-3 h-3" aria-hidden />
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label={label}
      className={cn(
        'flex justify-center items-center text-xs font-bold text-amber-700 bg-amber-100 rounded-full dark:bg-amber-950 dark:text-amber-400 shrink-0',
        sizeClass(small),
      )}
    >
      !
    </span>
  );
}
