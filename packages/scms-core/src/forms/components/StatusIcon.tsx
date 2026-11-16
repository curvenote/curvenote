import { Check } from 'lucide-react';

type StatusIconProps = {
  passed: boolean;
  label: string;
};

export function StatusIcon({ passed, label }: StatusIconProps) {
  if (passed) {
    return (
      <span
        role="img"
        aria-label={label}
        className="flex justify-center items-center w-5 h-5 text-green-700 bg-green-100 rounded-full dark:bg-green-950 dark:text-green-400 shrink-0"
      >
        <Check className="w-3 h-3" aria-hidden />
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label={label}
      className="flex justify-center items-center w-5 h-5 text-xs font-bold text-amber-700 bg-amber-100 rounded-full dark:bg-amber-950 dark:text-amber-400 shrink-0"
    >
      !
    </span>
  );
}
