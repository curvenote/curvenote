import { useEffect, useState, type ReactNode } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import { Spinner } from '@curvenote/design/spinner';

/**
 * The code boxes and footer every email code dialog shares (signup, My Account, Linked Accounts),
 * so the three read and line up the same: the code, a hint or the error under it, then "Send a new
 * code" on the left and the dialog's own secondary and submit buttons on the right. Goes inside
 * the dialog's `<fetcher.Form>`, after its header and hidden inputs.
 *
 * While the code is being checked (`busy`) the boxes are disabled and the last error is hidden, so
 * a wrong code's message doesn't stay up while the next one is checked.
 */
export function CodeEntry({
  error,
  busy,
  resetKey,
  wait,
  resending,
  onResend,
  secondary,
  submitLabel,
  busyLabel,
}: {
  error?: string;
  busy: boolean;
  /** Clears the boxes when it changes: pass the confirm fetcher's data. */
  resetKey?: unknown;
  /** Seconds until another code may be sent. */
  wait: number;
  resending: boolean;
  onResend: () => void;
  /** The outline button beside submit: Use another address, Later. */
  secondary: ReactNode;
  submitLabel: string;
  busyLabel: string;
}) {
  const shownError = busy ? undefined : error;
  return (
    <>
      <div className="space-y-3">
        <ui.CodeField
          label="Confirmation code"
          name="code"
          length={6}
          autoFocus
          disabled={busy}
          error={shownError}
          resetKey={resetKey}
        />
        {shownError ? null : (
          <p className="text-xs text-muted-foreground">
            The code works for 15 minutes. It may take a minute to arrive.
          </p>
        )}
      </div>
      <ui.DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between sm:items-center">
        <ui.Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={wait > 0 || busy || resending}
          onClick={onResend}
        >
          {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
        </ui.Button>
        <div className="flex gap-2 justify-end">
          {secondary}
          <ui.Button type="submit" size="sm" disabled={busy}>
            {busy && <Spinner data-icon="inline-start" />}
            {busy ? busyLabel : submitLabel}
          </ui.Button>
        </div>
      </ui.DialogFooter>
    </>
  );
}

/**
 * What a code dialog shows once the code is right. It stays until the person moves on with the
 * button (or closes the dialog), instead of vanishing after a moment.
 */
export function EmailConfirmed({
  address,
  doneLabel = 'Done',
  busy = false,
  onDone,
}: {
  address: string;
  doneLabel?: string;
  /** The caller is moving on: the button stays disabled. */
  busy?: boolean;
  onDone: () => void;
}) {
  return (
    <div className="flex flex-col items-center py-6 text-center duration-300 animate-in fade-in-0 zoom-in-95">
      <ui.DialogTitle className="sr-only">Email confirmed</ui.DialogTitle>
      <div role="status" className="flex flex-col gap-2 items-center">
        <CheckCircle2 className="text-success size-10" aria-hidden />
        <p className="text-base font-semibold">Email confirmed</p>
        <p className="text-sm text-muted-foreground">
          <span className="text-foreground">{address}</span> is confirmed.
        </p>
      </div>
      <ui.Button
        type="button"
        size="sm"
        className="mt-6"
        autoFocus
        disabled={busy}
        onClick={onDone}
      >
        {doneLabel}
      </ui.Button>
    </div>
  );
}

/** Seconds until `iso`, counting down; 0 once it has passed. */
export function useSecondsUntil(iso: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)) : 0;
}
