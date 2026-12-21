import { useSidebar } from '@curvenote/design/sidebar';

/** Is the menu collapsed to its rail of icons? Never on a phone, where it slides in whole. */
export function useCollapsed(): boolean {
  const { state, isMobile } = useSidebar();
  return state === 'collapsed' && !isMobile;
}
