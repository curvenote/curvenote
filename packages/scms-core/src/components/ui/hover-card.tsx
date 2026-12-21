import * as React from 'react';
import {
  HoverCard as LibraryHoverCard,
  HoverCardContent,
  HoverCardTrigger as LibraryHoverCardTrigger,
} from '@curvenote/design/hover-card';

/** Default hover delay before hover cards open (ms). */
export const DEFAULT_HOVER_CARD_OPEN_DELAY_MS = 800;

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
}: React.ComponentProps<typeof LibraryHoverCard>) {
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
      <LibraryHoverCard
        openDelay={openDelay}
        open={open}
        onOpenChange={handleOpenChange}
        {...props}
      />
    </HoverCardTriggerRefContext.Provider>
  );
}

function HoverCardTrigger({
  ref: forwardedRef,
  ...props
}: React.ComponentProps<typeof LibraryHoverCardTrigger>) {
  const triggerRef = React.useContext(HoverCardTriggerRefContext);
  const ref = React.useCallback(
    (node: HTMLAnchorElement | null) => {
      if (triggerRef) triggerRef.current = node;
      if (typeof forwardedRef === 'function') forwardedRef(node);
      else if (forwardedRef) forwardedRef.current = node;
    },
    [triggerRef, forwardedRef],
  );
  return <LibraryHoverCardTrigger ref={ref} {...props} />;
}

export { HoverCard, HoverCardTrigger, HoverCardContent };
