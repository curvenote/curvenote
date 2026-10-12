import * as React from 'react';
import * as HoverCardPrimitive from '@radix-ui/react-hover-card';

import { cn } from '../../utils/cn.js';

/** Default hover delay before hover cards open (ms). */
export const DEFAULT_HOVER_CARD_OPEN_DELAY_MS = 800;

const floatingPanelShadowClass =
  'shadow-[0_1px_3px_rgba(27,31,36,0.08),0_8px_24px_rgba(140,149,159,0.2)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.4),0_8px_24px_rgba(0,0,0,0.5)]';

const HoverCardTriggerRefContext =
  React.createContext<React.MutableRefObject<HTMLElement | null> | null>(null);

/** Whether the pointer is over the trigger, or the trigger has keyboard focus. */
function isTriggerActive(trigger: HTMLElement | null) {
  if (!trigger) return false;
  return (
    trigger.matches(':hover, :focus-visible') || trigger.querySelector(':focus-visible') !== null
  );
}

/**
 * Radix starts an open timer on every pointer enter (including on a card that is still
 * animating closed) and nothing cancels it if that element disappears from under the
 * pointer, so cards could open well after the user had moved on. Only honour an open
 * request if the trigger is still hovered or focused when the delay elapses.
 */
function HoverCard({
  openDelay = DEFAULT_HOVER_CARD_OPEN_DELAY_MS,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof HoverCardPrimitive.Root>) {
  const triggerRef = React.useRef<HTMLElement | null>(null);
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const open = openProp ?? uncontrolledOpen;

  const handleOpenChange = React.useCallback(
    (next: boolean) => {
      if (next && !isTriggerActive(triggerRef.current)) return;
      if (openProp === undefined) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [openProp, onOpenChange],
  );

  return (
    <HoverCardTriggerRefContext.Provider value={triggerRef}>
      <HoverCardPrimitive.Root
        openDelay={openDelay}
        open={open}
        onOpenChange={handleOpenChange}
        {...props}
      />
    </HoverCardTriggerRefContext.Provider>
  );
}

const HoverCardTrigger = React.forwardRef<
  React.ElementRef<typeof HoverCardPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof HoverCardPrimitive.Trigger>
>((props, forwardedRef) => {
  const triggerRef = React.useContext(HoverCardTriggerRefContext);
  const ref = React.useCallback(
    (node: HTMLAnchorElement | null) => {
      if (triggerRef) triggerRef.current = node;
      if (typeof forwardedRef === 'function') forwardedRef(node);
      else if (forwardedRef) forwardedRef.current = node;
    },
    [triggerRef, forwardedRef],
  );
  return <HoverCardPrimitive.Trigger ref={ref} {...props} />;
});
HoverCardTrigger.displayName = HoverCardPrimitive.Trigger.displayName;

const HoverCardArrow = HoverCardPrimitive.Arrow;

const HoverCardContent = React.forwardRef<
  React.ElementRef<typeof HoverCardPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof HoverCardPrimitive.Content>
>(({ className, align = 'center', sideOffset = 4, ...props }, ref) => (
  <HoverCardPrimitive.Portal>
    <HoverCardPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      className={cn(
        'z-50 w-64 rounded-md border border-border bg-popover p-4 text-popover-foreground outline-hidden data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2',
        floatingPanelShadowClass,
        className,
      )}
      {...props}
    />
  </HoverCardPrimitive.Portal>
));
HoverCardContent.displayName = HoverCardPrimitive.Content.displayName;

export { HoverCard, HoverCardTrigger, HoverCardContent, HoverCardArrow };
