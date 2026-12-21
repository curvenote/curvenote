import * as React from 'react';

import { Tooltip, TooltipContent, TooltipTrigger } from '../generated/ui/tooltip.js';

/** A toggle's tooltip: its words, or `TooltipContent`'s props (`side`, `align` and the rest). */
export type ToggleTooltip = string | React.ComponentProps<typeof TooltipContent>;

/**
 * Wraps a toggle's children so the toggle carries a tooltip and keeps its own `data-state`.
 *
 * Wrapping a toggle in `<TooltipTrigger asChild>` breaks it: the trigger sets its own
 * `data-state` (`closed`, `delayed-open`, `instant-open`) on its child, and a toggle spreads
 * its props after its own, so the tooltip's state overwrites `on`/`off` and the toggle never
 * looks chosen. So the nesting is turned inside out: the toggle renders `asChild` onto the
 * trigger, and the trigger is the button. A Slot child's own props win the merge, but the
 * trigger is given none of its own here, so the toggle's `data-state`, `aria-pressed` and
 * handlers reach the trigger as props, and the trigger spreads props after its own state,
 * so `on`/`off` wins. The tooltip still anchors to the one button, centered on it.
 */
export function withTooltip(
  tooltip: ToggleTooltip | undefined,
  asChild: boolean | undefined,
  children: React.ReactNode,
) {
  if (!tooltip) return { asChild, children, wrap: (toggle: React.ReactNode) => toggle };
  const content = typeof tooltip === 'string' ? { children: tooltip } : tooltip;
  return {
    asChild: true,
    children: <TooltipTrigger asChild={asChild}>{children}</TooltipTrigger>,
    wrap: (toggle: React.ReactNode) => (
      <Tooltip>
        {toggle}
        <TooltipContent side="bottom" {...content} />
      </Tooltip>
    ),
  };
}
