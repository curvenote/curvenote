import { Button } from './button.js';
import type { ButtonProps } from './button.js';
import { Spinner } from '@curvenote/design/spinner';

/**
 * @deprecated Use a disabled Button with a Spinner inside. Kept for extensions
 * that still use it; it will be removed in a later release.
 */
export interface StatefulButtonProps extends ButtonProps {
  busy?: boolean;
  busyMessage?: string;
  overlayBusy?: boolean;
}

/** @deprecated See StatefulButtonProps. */
export function StatefulButton({
  children,
  busy,
  busyMessage,
  disabled,
  overlayBusy,
  ...props
}: StatefulButtonProps) {
  void overlayBusy;
  return (
    <Button disabled={busy || disabled} {...props}>
      {busy && <Spinner data-icon="inline-start" />}
      {busy ? (busyMessage ?? children) : children}
    </Button>
  );
}
