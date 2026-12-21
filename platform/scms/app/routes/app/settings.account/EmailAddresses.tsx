import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useFetcher } from 'react-router';
import {
  CheckCircle2,
  CircleAlert,
  EllipsisVertical,
  Mail,
  MailCheck,
  Plus,
  Send,
  Star,
  Trash2,
} from 'lucide-react';
import { cn, ui } from '@curvenote/scms-core';
import type { VerifyEmailResult } from '../../../components/VerifyEmailForm';
import { ConfirmEmailDialog } from './ConfirmEmailDialog';
import { SignInAgain, useSignInAgain } from '../../../components/SignInAgain';
import { Checkbox } from '@curvenote/design/checkbox';
import { Input } from '@curvenote/design/input';
import { Label } from '@curvenote/design/label';
import { Spinner } from '@curvenote/design/spinner';

type Result = { ok?: boolean; on?: boolean; error?: { message?: string } };

/** One of the user's addresses, as the loader lists them (primary first). */
export type Email = {
  address: string;
  confirmed: boolean;
  primary: boolean;
  added: string | null;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

/**
 * Every address on the account, primary first, and Email me notifications (the setting that had
 * a page of its own, Email Preferences; old links land here, at `#emails`): add an address and
 * confirm it with a code, make a confirmed one primary, remove any but the primary.
 */
export function EmailAddresses({
  emails,
  canEdit,
  canConfirm,
  proveWith,
  notifications,
}: {
  emails: Email[];
  /** Whether the user may add, remove or choose the primary address. */
  canEdit: boolean;
  /**
   * Whether confirming addresses is on (`app.emailVerification.enabled`). Off, the addresses are
   * listed with no Add email, Confirm, or Confirmed and Not confirmed tags.
   */
  canConfirm: boolean;
  /** The address to prove before adding another, or null when no proof is needed now. */
  proveWith: string | null;
  /** Null when the user can't see or change the setting. */
  notifications: { on: boolean; canChange: boolean } | null;
}) {
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState<{ address: string; resendAt: string | null }>();
  // Proving an address already confirmed on the account: once its code is entered, `then` runs.
  const [proving, setProving] = useState<{
    address: string;
    resendAt: string | null;
    then: () => void;
  }>();
  const primary = emails.find((e) => e.primary);
  const onSent = (address: string, resendAt: string | null) => setConfirming({ address, resendAt });
  const prove = (address: string, then: () => void) =>
    setProving({ address, resendAt: null, then });

  return (
    <ui.Section id="emails" className="scroll-mt-4">
      <ui.SectionHead
        title="Email addresses"
        action={
          canEdit &&
          canConfirm &&
          !adding && (
            <ui.Button
              variant="outline"
              size="sm"
              // Prove an address already on the account first, if this session hasn't lately.
              onClick={() =>
                proveWith ? prove(proveWith, () => setAdding(true)) : setAdding(true)
              }
            >
              <Plus /> Add email
            </ui.Button>
          )
        }
      >
        Account notices go to your primary address.
        {canConfirm && ' Confirm an address before you use it.'}
      </ui.SectionHead>

      {emails.length > 0 ? (
        <ul className="divide-y">
          {emails.map((email) => (
            <EmailRow
              key={email.address}
              email={email}
              canEdit={canEdit}
              canConfirm={canConfirm}
              onSent={onSent}
            />
          ))}
        </ul>
      ) : (
        <p className="px-5 py-3 text-sm text-muted-foreground">
          Your account has no email address.
        </p>
      )}

      {adding && (
        <AddEmail
          emails={emails}
          onProve={prove}
          onCancel={() => setAdding(false)}
          onSent={(address, resendAt) => {
            setAdding(false);
            onSent(address, resendAt);
          }}
        />
      )}

      {primary && notifications && (
        <Notifications
          email={primary.address}
          on={notifications.on}
          canChange={notifications.canChange}
        />
      )}

      {confirming && (
        <ConfirmEmailDialog
          address={confirming.address}
          open
          resendAt={confirming.resendAt}
          onResent={(resendAt) => setConfirming({ ...confirming, resendAt })}
          onClose={() => setConfirming(undefined)}
        />
      )}

      {proving && (
        <ConfirmEmailDialog
          address={proving.address}
          open
          resendAt={proving.resendAt}
          onResent={(resendAt) => setProving({ ...proving, resendAt })}
          onClose={() => setProving(undefined)}
          onProved={() => {
            setProving(undefined);
            proving.then();
          }}
        />
      )}
    </ui.Section>
  );
}

/**
 * The inline form under the list: a new address, checked here and on the server. The proof was
 * asked for when Add email was pressed; if it has gone stale since, the server asks again
 * (`proveWith`), and the address is added once it's given.
 */
function AddEmail({
  emails,
  onProve,
  onCancel,
  onSent,
}: {
  emails: Email[];
  onProve: (address: string, then: () => void) => void;
  onCancel: () => void;
  onSent: (address: string, resendAt: string | null) => void;
}) {
  const add = useFetcher<VerifyEmailResult>();
  const [address, setAddress] = useState('');
  const [touched, setTouched] = useState(false);
  const clean = address.trim().toLowerCase();
  const bad = !EMAIL.test(clean);
  const dupe = emails.some((e) => e.address === clean);
  const signInAgain = add.state === 'idle' && add.data?.signInAgain;
  const serverError = add.state === 'idle' && !signInAgain ? add.data?.error?.message : undefined;

  useEffect(() => {
    if (add.state !== 'idle' || !add.data) return;
    if (add.data.sent && add.data.email) onSent(add.data.email, add.data.resendAt ?? null);
    else if (add.data.proveWith) onProve(add.data.proveWith, addIt);
  }, [add.state, add.data]);

  const addIt = () => add.submit({ intent: 'email-add', email: clean }, { method: 'post' });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (bad || dupe) return;
    addIt();
  };

  return (
    <div className="px-5 py-4 space-y-3 border-t">
      <form onSubmit={submit} noValidate className="flex flex-col gap-2">
        <Label htmlFor="new-email" className="text-foreground">
          New email address
        </Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="new-email"
            type="email"
            autoFocus
            value={address}
            placeholder="name@example.org"
            aria-invalid={(touched && bad) || dupe || !!serverError || undefined}
            onChange={(e) => setAddress(e.target.value)}
            onBlur={() => address && setTouched(true)}
            className="h-9 sm:max-w-sm"
          />
          <div className="flex gap-2">
            <ui.Button
              type="submit"
              size="sm"
              className="h-9"
              disabled={add.state !== 'idle' || !clean}
            >
              {add.state !== 'idle' && <Spinner data-icon="inline-start" />}
              {add.state !== 'idle' ? (
                'Sending code'
              ) : (
                <>
                  <Send /> Send code
                </>
              )}
            </ui.Button>
            <ui.Button type="button" variant="outline" size="sm" className="h-9" onClick={onCancel}>
              Cancel
            </ui.Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {dupe ? (
            <span className="text-destructive">That address is already on your account.</span>
          ) : touched && bad ? (
            <span className="text-destructive">Enter an email address, like name@example.org.</span>
          ) : serverError ? (
            <span className="text-destructive">{serverError}</span>
          ) : (
            'We’ll send a 6-digit code to confirm it’s yours.'
          )}
        </p>
      </form>
      {signInAgain && add.data?.error?.message ? (
        <SignInAgain message={add.data.error.message} />
      ) : null}
    </div>
  );
}

/**
 * One address: its tags, a Confirm button while it isn't confirmed, and a menu to resend the
 * code, make it primary (once confirmed) or remove it (never the primary). Each action has its
 * own fetcher.
 */
function EmailRow({
  email,
  canEdit,
  canConfirm,
  onSent,
}: {
  email: Email;
  canEdit: boolean;
  canConfirm: boolean;
  onSent: (address: string, resendAt: string | null) => void;
}) {
  const reasonId = useId();
  const send = useFetcher<VerifyEmailResult>();
  const primary = useFetcher<{ ok?: boolean; error?: { message?: string } }>();
  const remove = useFetcher<{ ok?: boolean; error?: { message?: string } }>();
  const [removing, setRemoving] = useState(false);
  const signInAgainNow = useSignInAgain();
  const sendCode = () =>
    send.submit({ intent: 'verify-email-send', email: email.address }, { method: 'post' });

  useEffect(() => {
    if (send.state !== 'idle' || !send.data) return;
    if (send.data.sent) onSent(email.address, send.data.resendAt ?? null);
    else if (send.data.error) {
      ui.toastError('Couldn’t send a code', {
        description: send.data.error.message,
        action: send.data.signInAgain
          ? { label: 'Sign in again', onClick: signInAgainNow }
          : undefined,
      });
    }
  }, [send.state, send.data]);

  useEffect(() => {
    if (primary.state !== 'idle' || !primary.data) return;
    if (primary.data.ok) ui.toastSuccess(`${email.address} is now your primary email`);
    else
      ui.toastError('Couldn’t change your primary email', {
        description: primary.data.error?.message,
      });
  }, [primary.state, primary.data]);

  useEffect(() => {
    if (remove.state !== 'idle' || !remove.data) return;
    if (remove.data.ok) ui.toastSuccess(`${email.address} removed`);
    else ui.toastError('Couldn’t remove this address', { description: remove.data.error?.message });
  }, [remove.state, remove.data]);

  const busy = send.state !== 'idle' || primary.state !== 'idle' || remove.state !== 'idle';

  return (
    <li className="flex gap-3 items-center px-5 py-3">
      <Mail
        className={cn(
          'size-4 shrink-0',
          email.confirmed ? 'text-muted-foreground' : 'text-muted-foreground/50',
        )}
      />
      <div className="flex-1 min-w-0">
        <p className="flex flex-wrap gap-2 items-center text-sm">
          <span className="truncate">{email.address}</span>
          {email.primary && (
            <ui.Tag tone="primary">
              <Star data-icon="inline-start" aria-hidden /> Primary
            </ui.Tag>
          )}
          {canConfirm &&
            (email.confirmed ? (
              <ui.Badge variant="green">
                <CheckCircle2 data-icon="inline-start" aria-hidden /> Confirmed
              </ui.Badge>
            ) : (
              <ui.Badge variant="orange">
                <CircleAlert data-icon="inline-start" aria-hidden /> Not confirmed
              </ui.Badge>
            ))}
        </p>
        {email.added && (
          <p className="mt-0.5 text-xs text-muted-foreground">
            Added {dateFormat.format(new Date(email.added))}
          </p>
        )}
      </div>
      {canConfirm && !email.confirmed && (
        <ui.Button variant="outline" size="sm" disabled={send.state !== 'idle'} onClick={sendCode}>
          {send.state !== 'idle' && <Spinner data-icon="inline-start" />}
          {send.state !== 'idle' ? (
            'Sending code'
          ) : (
            <>
              <MailCheck /> Confirm
            </>
          )}
        </ui.Button>
      )}
      {(canEdit || (canConfirm && !email.confirmed)) && (
        <ui.Menu>
          <ui.MenuTrigger asChild>
            <ui.Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for ${email.address}`}
              disabled={busy}
            >
              <EllipsisVertical />
            </ui.Button>
          </ui.MenuTrigger>
          <ui.MenuContent align="end" className="w-56">
            {canConfirm && !email.confirmed && (
              <ui.MenuItem onSelect={sendCode} className="flex items-center">
                <Send className="mr-3 size-4" /> Enter or resend code
              </ui.MenuItem>
            )}
            {canEdit && (
              <ui.MenuItem
                disabled={email.primary || !email.confirmed}
                aria-describedby={email.primary || !email.confirmed ? reasonId : undefined}
                onSelect={() =>
                  primary.submit(
                    { intent: 'email-make-primary', email: email.address },
                    { method: 'post' },
                  )
                }
                className="flex items-center"
              >
                <Star className="mr-3 size-4" /> Make primary
              </ui.MenuItem>
            )}
            {canEdit && (
              <ui.MenuItem
                disabled={email.primary}
                aria-describedby={email.primary ? reasonId : undefined}
                onSelect={() => setRemoving(true)}
                className="flex items-center group/remove"
              >
                <Trash2 className="mr-3 transition-colors size-4 group-data-[highlighted]/remove:text-destructive" />{' '}
                Remove email
              </ui.MenuItem>
            )}
            {/* Say why items are grayed out, as Linked Accounts' menus do. */}
            {canEdit && (email.primary || !email.confirmed) && (
              <p id={reasonId} className="px-4 py-1.5 text-xs text-muted-foreground">
                {email.primary
                  ? 'This is your primary address. To remove it, make another address primary first.'
                  : 'Confirm this address before you make it primary.'}
              </p>
            )}
          </ui.MenuContent>
        </ui.Menu>
      )}

      <ui.Dialog open={removing} onOpenChange={setRemoving}>
        <ui.DialogContent>
          <ui.DialogHeader>
            <ui.DialogTitle>Remove {email.address}?</ui.DialogTitle>
            <ui.DialogDescription>
              We won’t send anything to this address any more. You can add it back, but you’ll need
              to confirm it again.
            </ui.DialogDescription>
          </ui.DialogHeader>
          <ui.DialogFooter>
            <ui.Button variant="outline" onClick={() => setRemoving(false)}>
              Cancel
            </ui.Button>
            <ui.Button
              variant="destructive"
              onClick={() => {
                remove.submit({ intent: 'email-remove', email: email.address }, { method: 'post' });
                setRemoving(false);
              }}
            >
              Remove email
            </ui.Button>
          </ui.DialogFooter>
        </ui.DialogContent>
      </ui.Dialog>
    </li>
  );
}

function Notifications({
  email,
  on: saved,
  canChange,
}: {
  email: string;
  on: boolean;
  canChange: boolean;
}) {
  const fetcher = useFetcher<Result>();
  // Show the new setting while it saves.
  const pending = fetcher.formData?.get('notifications');
  const on = pending ? pending === 'on' : saved;

  const handled = useRef<Result | undefined>(undefined);
  useEffect(() => {
    const result = fetcher.state === 'idle' ? fetcher.data : undefined;
    if (!result || handled.current === result) return;
    handled.current = result;
    if (result.ok) ui.toastSuccess(result.on ? 'Notifications on' : 'Notifications off');
    else ui.toastError('Couldn’t change notifications', { description: result.error?.message });
  }, [fetcher.state, fetcher.data]);

  return (
    <label
      className={cn(
        'flex gap-3 items-start px-5 py-4 border-t bg-muted/40',
        canChange && 'cursor-pointer',
      )}
    >
      <Checkbox
        checked={on}
        disabled={!canChange}
        onCheckedChange={(value) =>
          fetcher.submit(
            { intent: 'notifications', notifications: value ? 'on' : 'off' },
            { method: 'post' },
          )
        }
      />
      <span>
        <span className="block text-sm font-medium">Email me notifications</span>
        <span className="block text-xs text-muted-foreground">
          Updates about your works and sites, sent to {email}. Emails about your account and its
          security always come.
        </span>
      </span>
    </label>
  );
}
