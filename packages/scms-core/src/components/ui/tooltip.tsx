import * as React from 'react';
import {
  Tooltip as LibraryTooltip,
  TooltipContent,
  TooltipProvider as LibraryTooltipProvider,
  TooltipTrigger,
} from '@curvenote/design/tooltip';
import { InfoIcon } from 'lucide-react';

import { cn } from '../../utils/cn.js';

/** Default hover delay before tooltips open (ms). The library's default is 0. */
export const DEFAULT_TOOLTIP_DELAY_MS = 800;

function TooltipProvider({
  delayDuration = DEFAULT_TOOLTIP_DELAY_MS,
  ...props
}: React.ComponentProps<typeof LibraryTooltipProvider>) {
  return <LibraryTooltipProvider delayDuration={delayDuration} {...props} />;
}

/** The library's tooltip, in a provider of its own so it works anywhere with the SCMS's delay. */
function Tooltip({
  delayDuration = DEFAULT_TOOLTIP_DELAY_MS,
  ...props
}: React.ComponentProps<typeof LibraryTooltip>) {
  return (
    <TooltipProvider delayDuration={delayDuration}>
      <LibraryTooltip {...props} />
    </TooltipProvider>
  );
}

type TooltipSide = React.ComponentProps<typeof TooltipContent>['side'];

/** A tooltip with one line of text, around the element it explains. */
function SimpleTooltip({
  title,
  side,
  sideOffset,
  delayDuration = DEFAULT_TOOLTIP_DELAY_MS,
  children,
  asChild = true,
  className,
}: {
  title: string;
  side?: TooltipSide;
  sideOffset?: number;
  delayDuration?: number;
  children: React.ReactNode;
  asChild?: boolean;
  className?: string;
}) {
  return (
    <Tooltip delayDuration={delayDuration}>
      <TooltipTrigger asChild={asChild}>{children}</TooltipTrigger>
      <TooltipContent side={side} sideOffset={sideOffset} className={className}>
        {title}
      </TooltipContent>
    </Tooltip>
  );
}

function SimpleTooltipWithIcon({
  title,
  side,
  sideOffset,
  delayDuration = DEFAULT_TOOLTIP_DELAY_MS,
  className,
}: {
  title: string;
  side?: TooltipSide;
  sideOffset?: number;
  delayDuration?: number;
  /** Classes for the icon, e.g. to size it against the text it sits beside. */
  className?: string;
}) {
  return (
    <SimpleTooltip title={title} side={side} sideOffset={sideOffset} delayDuration={delayDuration}>
      <InfoIcon
        className={cn('block w-[1.25em] h-[1.25em] shrink-0 text-muted-foreground', className)}
      />
    </SimpleTooltip>
  );
}

export {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
  SimpleTooltip,
  SimpleTooltipWithIcon,
};
