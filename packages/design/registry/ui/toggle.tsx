import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils.js';
import { Toggle as TogglePrimitive } from 'radix-ui';
import { withTooltip, type ToggleTooltip } from '../../lib/toggle-tooltip.js';

const toggleVariants = cva(
  'cn-toggle group/toggle inline-flex items-center justify-center whitespace-nowrap outline-none hover:bg-muted focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'cn-toggle-variant-default',
        outline: 'cn-toggle-variant-outline',
      },
      size: {
        default: 'cn-toggle-size-default',
        sm: 'cn-toggle-size-sm',
        lg: 'cn-toggle-size-lg',
        xs: 'cn-toggle-size-xs',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

function Toggle({
  className,
  variant = 'default',
  size = 'default',
  tooltip,
  asChild,
  children,
  ...props
}: React.ComponentProps<typeof TogglePrimitive.Root> &
  VariantProps<typeof toggleVariants> & {
    /** A tooltip for the toggle (an icon-only one needs it). Use this, not a `Tooltip` around it. */
    tooltip?: ToggleTooltip;
  }) {
  const inner = withTooltip(tooltip, asChild, children);
  return inner.wrap(
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
      asChild={inner.asChild}
    >
      {inner.children}
    </TogglePrimitive.Root>,
  );
}

export { Toggle, toggleVariants };
