import * as React from 'react';
import { Loader2Icon } from 'lucide-react';

import { cn } from '../../lib/utils.js';

/*
 * shadcn's spinner, a spinning loader icon, that a theme can replace (LOCAL in scripts/pull.mjs):
 * inside `SpinnerProvider`, every `Spinner`, the ones the library's own components draw too (a
 * loading toast), is the one it's given.
 * `tone` is for such a spinner: "current" asks for the text's color, as an icon would.
 */

type SpinnerProps = React.ComponentProps<'svg'> & { tone?: 'brand' | 'current' };

const SpinnerContext = React.createContext<React.ComponentType<SpinnerProps> | null>(null);

/** Gives every `Spinner` inside it the theme's own spinner. */
function SpinnerProvider({
  spinner,
  children,
}: {
  spinner: React.ComponentType<SpinnerProps>;
  children?: React.ReactNode;
}) {
  return <SpinnerContext.Provider value={spinner}>{children}</SpinnerContext.Provider>;
}

function Spinner({ className, tone, ...props }: SpinnerProps) {
  const Themed = React.useContext(SpinnerContext);
  if (Themed) {
    return <Themed className={className} tone={tone} {...props} />;
  }
  return (
    <Loader2Icon
      data-slot="spinner"
      role="status"
      aria-label="Loading"
      className={cn('size-4 animate-spin', className)}
      {...props}
    />
  );
}

export { Spinner, SpinnerProvider, type SpinnerProps };
