import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';
import { ShieldCheck } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import type { VerifyEmailResult } from '../../../components/VerifyEmailForm';
import { CodeEntry, EmailConfirmed, useSecondsUntil } from '../../../components/CodeEntry';
import { Spinner } from '@curvenote/design/spinner';

/**
 * Confirm the address: we've sent a 6-digit code; type or paste it. The code is checked on the
 * server (`intent=verify-email-confirm` on this page's action). A right one says so, as every code
 * dialog does, until Done closes the dialog.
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
  const wait = useSecondsUntil(open ? resendAt : null);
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
  }, [confirm.state, confirm.data]);

  useEffect(() => {
    if (resend.state !== 'idle' || !resend.data?.sent) return;
    onResent(resend.data.resendAt ?? null);
    ui.toastSuccess(`New code sent to ${address}`);
  }, [resend.state, resend.data]);

  return (
    <ui.Dialog open={open} onOpenChange={(o) => !o && !busy && first.state === 'idle' && onClose()}>
      <ui.DialogContent className="sm:max-w-lg">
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
              <ui.Button
                type="button"
                size="sm"
                autoFocus
                disabled={first.state !== 'idle'}
                onClick={() =>
                  first.submit({ intent: 'email-prove-send', email: address }, { method: 'post' })
                }
              >
                {first.state !== 'idle' && <Spinner data-icon="inline-start" />}
                {first.state !== 'idle' ? 'Sending code' : 'Continue'}
              </ui.Button>
            </ui.DialogFooter>
          </div>
        ) : confirmed ? (
          <EmailConfirmed address={address} onDone={onClose} />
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
            <CodeEntry
              error={error}
              busy={busy}
              resetKey={confirm.data}
              wait={wait}
              resending={resend.state !== 'idle'}
              onResend={() =>
                resend.submit(
                  { intent: proving ? 'email-prove-send' : 'verify-email-send', email: address },
                  { method: 'post' },
                )
              }
              secondary={
                <ui.Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onClose}
                  disabled={busy}
                >
                  Later
                </ui.Button>
              }
              submitLabel="Confirm"
              busyLabel="Confirming"
            />
          </confirm.Form>
        )}
      </ui.DialogContent>
    </ui.Dialog>
  );
}
