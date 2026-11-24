import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';
import { CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import { VERIFIED_PAUSE_MS, type VerifyEmailResult } from '../../../components/VerifyEmailForm';

const LENGTH = 6;

/** Seconds until `iso`, counting down while `active`; 0 once it has passed. */
function useSecondsUntil(iso: string | null, active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso || !active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [iso, active]);
  return iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)) : 0;
}

/**
 * Confirm the address: we've sent a 6-digit code; type or paste it. The code is checked on the
 * server (`intent=verify-email-confirm` on this page's action). A right one says so for a moment,
 * as every code dialog does, then the dialog closes. Jane's design from the profile demo (Early
 * Access, `scms-profile/dialogs.tsx`).
 *
 * With `onProved` it asks for a fresh proof instead (`intent=email-prove`), before another address
 * can be added: first it says what's about to happen, and Continue sends the code to `address`,
 * one already confirmed on the account (`intent=email-prove-send`). A right code calls `onProved`
 * straight away.
 */
export function ConfirmEmailDialog({
  address,
  open,
  resendAt,
  onResent,
  onClose,
  onProved,
}: {
  address: string;
  open: boolean;
  /** When another code may be sent. */
  resendAt: string | null;
  onResent: (resendAt: string | null) => void;
  onClose: () => void;
  /** Ask for a fresh proof of this address, and call this once the code is right. */
  onProved?: () => void;
}) {
  const proving = !!onProved;
  const confirm = useFetcher<VerifyEmailResult>();
  const resend = useFetcher<VerifyEmailResult>();
  const first = useFetcher<VerifyEmailResult>();
  const [confirmed, setConfirmed] = useState(false);
  // Proving starts by saying why, and sends the code only on Continue.
  const [explaining, setExplaining] = useState(proving);
  const wait = useSecondsUntil(resendAt, open);
  const busy = confirm.state !== 'idle';
  const error =
    confirm.state === 'idle'
      ? (confirm.data?.error?.message ?? resend.data?.error?.message)
      : undefined;

  useEffect(() => {
    if (!open) return;
    setConfirmed(false);
    setExplaining(proving);
  }, [open]);

  useEffect(() => {
    if (first.state !== 'idle' || !first.data?.sent) return;
    onResent(first.data.resendAt ?? null);
    setExplaining(false);
  }, [first.state, first.data]);

  useEffect(() => {
    if (confirm.state !== 'idle' || !onProved || !confirm.data?.proved) return;
    onProved();
  }, [confirm.state, confirm.data]);

  useEffect(() => {
    if (confirm.state !== 'idle' || !confirm.data?.verified) return;
    setConfirmed(true);
    const timer = setTimeout(onClose, VERIFIED_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [confirm.state, confirm.data]);

  useEffect(() => {
    if (resend.state !== 'idle' || !resend.data?.sent) return;
    onResent(resend.data.resendAt ?? null);
    ui.toastSuccess(`New code sent to ${address}`);
  }, [resend.state, resend.data]);

  return (
    <ui.Dialog open={open} onOpenChange={(o) => !o && !busy && first.state === 'idle' && onClose()}>
      <ui.DialogContent className="sm:max-w-xl">
        {explaining ? (
          <div className="grid gap-4">
            <ui.DialogHeader className="items-center pt-2 text-center sm:text-center">
              <div className="flex justify-center items-center mb-2 rounded-full size-14 bg-primary/10">
                <ShieldCheck className="size-7 text-primary" aria-hidden />
              </div>
              <ui.DialogTitle className="text-xl">Confirm it’s you</ui.DialogTitle>
              <ui.DialogDescription className="text-base text-foreground">
                Before you add an email address, we check that it’s really you.
              </ui.DialogDescription>
            </ui.DialogHeader>
            <div className="space-y-3 text-sm text-center">
              <p className="text-muted-foreground">
                We’ll send a 6-digit code to{' '}
                <span className="font-medium text-foreground">{address}</span>.
              </p>
              {first.state === 'idle' && first.data?.error ? (
                <p role="alert" className="text-destructive">
                  {first.data.error.message}
                </p>
              ) : null}
            </div>
            <ui.DialogFooter>
              <ui.Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
                disabled={first.state !== 'idle'}
              >
                Cancel
              </ui.Button>
              <ui.StatefulButton
                type="button"
                size="sm"
                autoFocus
                busy={first.state !== 'idle'}
                busyMessage="Sending code"
                onClick={() =>
                  first.submit({ intent: 'email-prove-send', email: address }, { method: 'post' })
                }
              >
                Continue
              </ui.StatefulButton>
            </ui.DialogFooter>
          </div>
        ) : confirmed ? (
          <div
            role="status"
            className="flex flex-col gap-2 items-center py-6 text-center duration-300 animate-in fade-in-0 zoom-in-95"
          >
            <ui.DialogTitle className="sr-only">Email confirmed</ui.DialogTitle>
            <CheckCircle2 className="text-emerald-600 size-10" aria-hidden />
            <p className="text-base font-semibold">Email confirmed</p>
            <p className="text-sm text-muted-foreground">
              <span className="text-foreground">{address}</span> is confirmed.
            </p>
          </div>
        ) : (
          <confirm.Form method="post" noValidate className="grid gap-4">
            <ui.DialogHeader>
              <ui.DialogTitle>{proving ? 'Confirm it’s you' : 'Confirm your email'}</ui.DialogTitle>
              <ui.DialogDescription>
                {proving
                  ? 'Before you add an address, enter the code we sent to '
                  : 'We sent a 6-digit code to '}
                <span className="text-foreground">{address}</span>.
              </ui.DialogDescription>
            </ui.DialogHeader>
            <input
              type="hidden"
              name="intent"
              value={proving ? 'email-prove' : 'verify-email-confirm'}
            />
            <input type="hidden" name="email" value={address} />
            <div className="space-y-3">
              <ui.CodeField
                label="Confirmation code"
                name="code"
                length={LENGTH}
                autoFocus
                disabled={busy}
                error={error}
                resetKey={confirm.data}
              />
              {error ? null : (
                <p className="text-xs text-muted-foreground">
                  The code works for 15 minutes. It may take a minute to arrive.
                </p>
              )}
            </div>
            <ui.DialogFooter className="items-center sm:justify-between">
              <ui.Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={wait > 0 || busy || resend.state !== 'idle'}
                onClick={() =>
                  resend.submit(
                    { intent: proving ? 'email-prove-send' : 'verify-email-send', email: address },
                    { method: 'post' },
                  )
                }
              >
                {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
              </ui.Button>
              <div className="flex gap-2">
                <ui.Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onClose}
                  disabled={busy}
                >
                  Later
                </ui.Button>
                <ui.Button type="submit" size="sm" disabled={busy}>
                  {busy && <Loader2 className="animate-spin" />} Confirm
                </ui.Button>
              </div>
            </ui.DialogFooter>
          </confirm.Form>
        )}
      </ui.DialogContent>
    </ui.Dialog>
  );
}
