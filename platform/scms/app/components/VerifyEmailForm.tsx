import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';
import { CheckCircle2 } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import { SignInAgain } from './SignInAgain';

/** What the `verify-email-send` and `verify-email-confirm` actions answer. */
export type VerifyEmailResult = {
  sent?: boolean;
  verified?: boolean;
  /** A fresh proof was accepted (My Account, before adding an address). */
  proved?: boolean;
  /** Prove this address first: a code went to it. */
  proveWith?: string;
  email?: string;
  /** When another code may be sent. */
  resendAt?: string;
  error?: { message: string };
  /** The session signed in too long ago to confirm a first address: offer to sign in again. */
  signInAgain?: boolean;
};

/** How long the "Email confirmed" pane shows before whatever holds the form moves on. */
export const VERIFIED_PAUSE_MS = 1800;

/** Seconds until `iso`, counting down; 0 once it has passed. */
function useSecondsUntil(iso: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)) : 0;
}

/**
 * Verify an email address: send a code to it, then enter the code. Posts `intent=verify-email-send`
 * and `intent=verify-email-confirm` to the current route. A dialog over the address form says
 * what's about to happen, sends the code on Continue, then takes the code. Once the code is
 * accepted it says so in place of the code; `onVerified` is called then, and the caller waits
 * `VERIFIED_PAUSE_MS` before it closes or reloads anything.
 */
export function VerifyEmailForm({
  defaultEmail,
  onVerified,
}: {
  defaultEmail?: string | null;
  onVerified?: (email: string) => void;
}) {
  const send = useFetcher<VerifyEmailResult>();
  const resend = useFetcher<VerifyEmailResult>();
  const confirm = useFetcher<VerifyEmailResult>();
  const [address, setAddress] = useState(defaultEmail ?? '');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState<string | null>(null);
  const [verified, setVerified] = useState<string | null>(null);
  // The address to send a code to once Continue is pressed: the dialog says what's about to
  // happen first.
  const [asking, setAsking] = useState<string | null>(null);
  const wait = useSecondsUntil(sentTo ? resendAt : null);

  useEffect(() => {
    if (send.state !== 'idle' || !send.data?.sent || !send.data.email) return;
    setSentTo(send.data.email);
    setResendAt(send.data.resendAt ?? null);
    setAsking(null);
  }, [send.state, send.data]);

  useEffect(() => {
    if (resend.state !== 'idle' || !resend.data?.sent) return;
    setResendAt(resend.data.resendAt ?? null);
  }, [resend.state, resend.data]);

  useEffect(() => {
    if (confirm.state !== 'idle' || !confirm.data?.verified) return;
    setVerified(confirm.data.email ?? sentTo ?? '');
    onVerified?.(confirm.data.email ?? '');
  }, [confirm.state, confirm.data]);

  const addressForm = (
    <form
      className="space-y-3 text-sm"
      onSubmit={(event) => {
        // Say what's about to happen before any code is sent: Continue sends it.
        event.preventDefault();
        setAsking(address.trim());
      }}
    >
      <ui.TextField
        id="verify-email-address"
        label="Email address"
        name="email"
        type="email"
        autoComplete="email"
        required
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        error={send.data?.signInAgain ? undefined : send.data?.error?.message}
      />
      <ui.Button type="submit" size="sm">
        Confirm email
      </ui.Button>
    </form>
  );

  const verifiedPane = (
    <div
      role="status"
      className="flex flex-col gap-2 items-center py-6 text-center duration-300 animate-in fade-in-0 zoom-in-95"
    >
      <CheckCircle2 className="text-emerald-600 size-10" aria-hidden />
      <p className="text-base font-semibold">Email confirmed</p>
      <p className="text-sm text-muted-foreground">
        <span className="text-foreground">{verified}</span> is confirmed.
      </p>
    </div>
  );

  const resendError = resend.state === 'idle' ? resend.data?.error?.message : undefined;
  const codeForm = verified ? (
    verifiedPane
  ) : (
    <confirm.Form method="post" noValidate className="grid gap-4 text-sm">
      <input type="hidden" name="intent" value="verify-email-confirm" />
      <input type="hidden" name="email" value={sentTo ?? ''} />
      <div className="space-y-3">
        <ui.CodeField
          label="Confirmation code"
          name="code"
          autoFocus
          error={confirm.data?.error?.message ?? resendError}
          resetKey={confirm.data}
        />
        {confirm.data?.error || resendError ? null : (
          <p className="text-xs text-muted-foreground">
            The code works for 15 minutes. It may take a minute to arrive.
          </p>
        )}
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between sm:items-center">
        <ui.Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={wait > 0 || resend.state !== 'idle'}
          onClick={() =>
            resend.submit({ intent: 'verify-email-send', email: sentTo ?? '' }, { method: 'post' })
          }
        >
          {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
        </ui.Button>
        <div className="flex gap-2">
          <ui.Button type="button" size="sm" variant="outline" onClick={() => setSentTo(null)}>
            Use another address
          </ui.Button>
          <ui.StatefulButton
            type="submit"
            size="sm"
            busy={confirm.state !== 'idle'}
            busyMessage="Confirming"
          >
            Confirm
          </ui.StatefulButton>
        </div>
      </div>
    </confirm.Form>
  );

  const signInAgain =
    send.state === 'idle' && send.data?.signInAgain && send.data.error ? (
      <SignInAgain message={send.data.error.message} />
    ) : null;

  const sendError =
    send.state === 'idle' && !send.data?.signInAgain ? send.data?.error?.message : undefined;
  const introPane = (
    <div className="grid gap-4 text-sm">
      <div className="space-y-3">
        <p>
          We’ll send a 6-digit code to <span className="font-medium">{asking}</span>. Enter it on
          the next step to confirm the address is yours.
        </p>
        <p className="text-muted-foreground">
          The email may take a minute to arrive. If it doesn’t come, check your spam folder.
        </p>
        {sendError ? (
          <p role="alert" className="text-destructive">
            {sendError}
          </p>
        ) : null}
        {signInAgain}
      </div>
      <ui.DialogFooter>
        <ui.Button
          type="button"
          size="sm"
          variant="outline"
          disabled={send.state !== 'idle'}
          onClick={() => setAsking(null)}
        >
          Use another address
        </ui.Button>
        <ui.StatefulButton
          type="button"
          size="sm"
          autoFocus
          busy={send.state !== 'idle'}
          busyMessage="Sending code"
          onClick={() =>
            send.submit({ intent: 'verify-email-send', email: asking ?? '' }, { method: 'post' })
          }
        >
          Continue
        </ui.StatefulButton>
      </ui.DialogFooter>
    </div>
  );

  return (
    <>
      {addressForm}
      <ui.Dialog
        open={!!sentTo || !!asking}
        onOpenChange={(open) => {
          if (open || send.state !== 'idle') return;
          setSentTo(null);
          setAsking(null);
        }}
      >
        <ui.DialogContent
          className="sm:max-w-xl"
          onInteractOutside={(event) => event.preventDefault()}
        >
          {!sentTo ? (
            <ui.DialogHeader>
              <ui.DialogTitle>Confirm your email</ui.DialogTitle>
              <ui.DialogDescription>
                We check that this address is yours before we use it.
              </ui.DialogDescription>
            </ui.DialogHeader>
          ) : verified ? (
            <ui.DialogTitle className="sr-only">Email confirmed</ui.DialogTitle>
          ) : (
            <ui.DialogHeader>
              <ui.DialogTitle>Confirm your email</ui.DialogTitle>
              <ui.DialogDescription>
                We sent a 6-digit code to <span className="text-foreground">{sentTo}</span>.
              </ui.DialogDescription>
            </ui.DialogHeader>
          )}
          {sentTo ? codeForm : introPane}
        </ui.DialogContent>
      </ui.Dialog>
    </>
  );
}
