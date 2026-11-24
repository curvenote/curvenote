import type { ReactNode } from 'react';

type RegistrationRowProps = {
  label: string;
  children: ReactNode;
  action?: ReactNode;
};

export function RegistrationRow({ label, children, action }: RegistrationRowProps) {
  return (
    <div className="grid items-center gap-1 py-2 text-sm border-t sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:gap-4 first:border-t-0 first:pt-0 border-stone-200 dark:border-stone-700">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
      {action}
    </div>
  );
}
