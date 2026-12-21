import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';
import { email as emailAuth, ui } from '@curvenote/scms-core';
import { useSignInAgain } from '../../../components/SignInAgain';
import { CodeEntry, useSecondsUntil } from '../../../components/CodeEntry';
import { Spinner } from '@curvenote/design/spinner';

type Result = {
  sent?: boolean;
  ok?: boolean;
  email?: string;
  resendAt?: string;
  error?: { message: string };
  signInAgain?: boolean;
};

/**
 * Turns on email sign-in: send a code to an address, then confirm it in a dialog. Until the code
 * is confirmed, nothing changes on the account.
 */
export function EmailSignInCard({ defaultEmail }: { defaultEmail?: string | null }) {
  const send = useFetcher<Result>();
  const signInAgainNow = useSignInAgain();
  const confirm = useFetcher<Result>();
  const resend = useFetcher<Result>();
  const [address, setAddress] = useState(defaultEmail ?? '');
  const [sentTo, setSentTo] = useState<string | null>(null);
  // The countdown and any refusal come straight from the latest answers: no state to sync.
  const resent = resend.state === 'idle' && resend.data?.email === sentTo ? resend.data : undefined;
  const resendAt = latest(send.data?.resendAt, resent?.resendAt);
  const resendError = resend.state === 'idle' ? resend.data?.error?.message : undefined;
  const wait = useSecondsUntil(sentTo ? resendAt : null);

  useEffect(() => {
    if (send.state !== 'idle' || !send.data) return;
    if (send.data.sent && send.data.email) {
      setSentTo(send.data.email);
    } else if (send.data.error) {
      ui.toastError(send.data.error.message, {
        action: send.data.signInAgain
          ? { label: 'Sign in again', onClick: signInAgainNow }
          : undefined,
      });
    }
  }, [send.state, send.data]);

  useEffect(() => {
    if (confirm.state !== 'idle' || !confirm.data?.ok) return;
    ui.toastSuccess('Email sign-in is on');
    setSentTo(null);
  }, [confirm.state, confirm.data]);

  return (
    // An item in Linked Accounts' "Add an account" grid, laid out as the other providers' are.
    <li className="flex flex-col gap-3 p-5 bg-card sm:[&:last-child:nth-child(odd)]:col-span-2">
      <div className="flex gap-3 items-center h-8">
        <emailAuth.Badge size={20} />
        <p className="text-sm font-medium">Email</p>
      </div>
      <p className="flex-1 text-sm text-muted-foreground">
        Sign in with a code sent to this address.
      </p>
      <send.Form method="post" className="space-y-3 text-sm">
        <input type="hidden" name="intent" value="email-send" />
        <ui.TextField
          id="email-sign-in-address"
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
        <ui.Button type="submit" size="sm" variant="outline" disabled={send.state !== 'idle'}>
          {send.state !== 'idle' && <Spinner data-icon="inline-start" />}
          {send.state !== 'idle' ? 'Sending code' : 'Send a code'}
        </ui.Button>
      </send.Form>
      <ui.Dialog open={!!sentTo} onOpenChange={(open) => !open && setSentTo(null)}>
        {/* Clicking outside (the dev bar's Mailpit link, say) keeps the code. */}
        <ui.DialogContent
          className="sm:max-w-lg"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <confirm.Form method="post" noValidate className="grid gap-4">
            <ui.DialogHeader>
              <ui.DialogTitle>Confirm your email</ui.DialogTitle>
              <ui.DialogDescription>
                We sent a 6-digit code to <span className="text-foreground">{sentTo}</span>.
              </ui.DialogDescription>
            </ui.DialogHeader>
            <input type="hidden" name="intent" value="email-confirm" />
            <input type="hidden" name="email" value={sentTo ?? ''} />
            <CodeEntry
              error={confirm.data?.error?.message ?? resendError}
              busy={confirm.state !== 'idle'}
              resetKey={confirm.data}
              wait={wait}
              resending={resend.state !== 'idle'}
              onResend={() =>
                resend.submit({ intent: 'email-send', email: sentTo ?? '' }, { method: 'post' })
              }
              secondary={
                <ui.Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSentTo(null)}
                >
                  Use another address
                </ui.Button>
              }
              submitLabel="Turn on email sign-in"
              busyLabel="Turning on"
            />
          </confirm.Form>
        </ui.DialogContent>
      </ui.Dialog>
    </li>
  );
}

/** The later of two ISO times, or null when neither is set. */
function latest(a?: string, b?: string) {
  if (!a || !b) return a ?? b ?? null;
  return a > b ? a : b;
}
