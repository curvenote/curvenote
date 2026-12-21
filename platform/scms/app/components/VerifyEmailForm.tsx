import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';
import { ui } from '@curvenote/scms-core';
import { SignInAgain } from './SignInAgain';
import { CodeEntry, EmailConfirmed, useSecondsUntil } from './CodeEntry';
import { Spinner } from '@curvenote/design/spinner';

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

/**
 * Verify an email address: send a code to it, then enter the code. Posts `intent=verify-email-send`
 * and `intent=verify-email-confirm` to the current route. A dialog over the address form says
 * what's about to happen, sends the code on Continue, then takes the code. Once the code is
 * accepted it says so in place of the code, until Continue (or closing the dialog) calls
 * `onVerified`, when the caller moves on.
 */
export function VerifyEmailForm({
  defaultEmail,
  onVerified,
}: {
  defaultEmail?: string | null;
  onVerified?: (email: string) => void | Promise<void>;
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
  }, [confirm.state, confirm.data]);

  // Continue stays disabled while the caller moves on (signup reloads), so it can't fire twice;
  // if that fails it can be pressed again.
  const [movingOn, setMovingOn] = useState(false);
  const moveOn = async () => {
    if (movingOn) {
      return;
    }
    setMovingOn(true);
    try {
      await onVerified?.(verified ?? '');
    } finally {
      setMovingOn(false);
    }
  };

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

  const resendError = resend.state === 'idle' ? resend.data?.error?.message : undefined;
  const codeForm = verified ? (
    <EmailConfirmed address={verified} doneLabel="Continue" busy={movingOn} onDone={moveOn} />
  ) : (
    <confirm.Form method="post" noValidate className="grid gap-4 text-sm">
      <input type="hidden" name="intent" value="verify-email-confirm" />
      <input type="hidden" name="email" value={sentTo ?? ''} />
      <CodeEntry
        error={confirm.data?.error?.message ?? resendError}
        busy={confirm.state !== 'idle'}
        resetKey={confirm.data}
        wait={wait}
        resending={resend.state !== 'idle'}
        onResend={() =>
          resend.submit({ intent: 'verify-email-send', email: sentTo ?? '' }, { method: 'post' })
        }
        secondary={
          <ui.Button type="button" size="sm" variant="outline" onClick={() => setSentTo(null)}>
            Use another address
          </ui.Button>
        }
        submitLabel="Confirm"
        busyLabel="Confirming"
      />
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
        <ui.Button
          type="button"
          size="sm"
          autoFocus
          disabled={send.state !== 'idle'}
          onClick={() =>
            send.submit({ intent: 'verify-email-send', email: asking ?? '' }, { method: 'post' })
          }
        >
          {send.state !== 'idle' && <Spinner data-icon="inline-start" />}
          {send.state !== 'idle' ? 'Sending code' : 'Continue'}
        </ui.Button>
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
          if (verified) {
            moveOn();
            return;
          }
          setSentTo(null);
          setAsking(null);
        }}
      >
        <ui.DialogContent
          className="sm:max-w-lg"
          onInteractOutside={(event) => event.preventDefault()}
        >
          {!sentTo ? (
            <ui.DialogHeader>
              <ui.DialogTitle>Confirm your email</ui.DialogTitle>
              <ui.DialogDescription>
                We check that this address is yours before we use it.
              </ui.DialogDescription>
            </ui.DialogHeader>
          ) : verified ? null : (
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
