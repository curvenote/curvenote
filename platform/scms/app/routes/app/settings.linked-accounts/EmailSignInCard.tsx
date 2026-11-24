import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';
import { email as emailAuth, ui } from '@curvenote/scms-core';
import { useSignInAgain } from '../../../components/SignInAgain';

type Result = {
  sent?: boolean;
  ok?: boolean;
  email?: string;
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
  const [address, setAddress] = useState(defaultEmail ?? '');
  const [sentTo, setSentTo] = useState<string | null>(null);

  useEffect(() => {
    if (send.state !== 'idle' || !send.data) return;
    if (send.data.sent && send.data.email) setSentTo(send.data.email);
    else if (send.data.error) {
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
        <ui.StatefulButton
          type="submit"
          size="sm"
          variant="outline"
          busy={send.state !== 'idle'}
          busyMessage="Sending code"
        >
          Send a code
        </ui.StatefulButton>
      </send.Form>
      <ui.Dialog open={!!sentTo} onOpenChange={(open) => !open && setSentTo(null)}>
        {/* Clicking outside (the dev bar's Mailpit link, say) keeps the code. */}
        <ui.DialogContent
          className="sm:max-w-xl"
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
            <div className="space-y-3">
              <ui.CodeField
                label="Confirmation code"
                name="code"
                autoFocus
                error={confirm.data?.error?.message}
                resetKey={confirm.data}
              />
              {confirm.data?.error ? null : (
                <p className="text-xs text-muted-foreground">
                  The code works for 15 minutes. It may take a minute to arrive.
                </p>
              )}
            </div>
            <ui.DialogFooter className="items-center">
              <ui.Button type="button" size="sm" variant="outline" onClick={() => setSentTo(null)}>
                Use another address
              </ui.Button>
              <ui.StatefulButton
                type="submit"
                size="sm"
                busy={confirm.state !== 'idle'}
                busyMessage="Turning on"
              >
                Turn on email sign-in
              </ui.StatefulButton>
            </ui.DialogFooter>
          </confirm.Form>
        </ui.DialogContent>
      </ui.Dialog>
    </li>
  );
}
