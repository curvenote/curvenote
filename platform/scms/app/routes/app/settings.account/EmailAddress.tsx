import { useEffect, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import { CheckCircle2, CircleAlert, Mail, MailCheck } from 'lucide-react';
import { cn, ui } from '@curvenote/scms-core';
import { sendFakeCode, useBrowserProfile } from './browser-profile';
import { ConfirmEmailDialog } from './ConfirmEmailDialog';
import { Section, SectionHead, Tag } from './parts';

type Result = { ok?: boolean; on?: boolean; error?: { message?: string } };

/**
 * Confirming the address is switched off, so the page shows the address alone. The Confirm
 * button, its code dialog and the Confirmed badge are a preview kept in the browser
 * (`browser-profile.ts`).
 */
const EMAIL_CONFIRMATION = false;

/**
 * The account's email address, whether it's confirmed, and Email me notifications (the setting
 * that had a page of its own, Email Preferences). Old links to that page land here, at
 * `#emails`. Notifications are saved on the server; confirming the address is switched off
 * (`EMAIL_CONFIRMATION`).
 */
export function EmailAddress({
  userId,
  email,
  notifications,
}: {
  userId: string;
  email: string | null;
  /** Null when the user can't see or change the setting. */
  notifications: { on: boolean; canChange: boolean } | null;
}) {
  const local = useBrowserProfile(userId);
  const [confirming, setConfirming] = useState(false);
  const confirmed = !!email && local.confirmed === email;

  return (
    <Section id="emails" className="scroll-mt-4">
      <SectionHead title="Email address">
        Account notices go to this address.
        {EMAIL_CONFIRMATION && ' Confirm it so we know it’s yours.'}
      </SectionHead>

      {email ? (
        <div className="flex gap-3 items-center px-5 py-3">
          <Mail
            className={cn(
              'size-4 shrink-0',
              confirmed || !EMAIL_CONFIRMATION
                ? 'text-muted-foreground'
                : 'text-muted-foreground/50',
            )}
          />
          <p className="flex flex-wrap flex-1 gap-2 items-center min-w-0 text-sm">
            <span className="truncate">{email}</span>
            {!EMAIL_CONFIRMATION ? null : confirmed ? (
              <Tag tone="outline">
                <CheckCircle2 className="text-emerald-600 size-3" /> Confirmed
              </Tag>
            ) : (
              <Tag tone="outline">
                <CircleAlert className="text-amber-600 size-3" /> Not confirmed
              </Tag>
            )}
          </p>
          {EMAIL_CONFIRMATION && !confirmed && (
            <ui.Button
              variant="outline"
              size="sm"
              onClick={() => {
                sendFakeCode(userId);
                setConfirming(true);
              }}
            >
              <MailCheck /> Confirm
            </ui.Button>
          )}
        </div>
      ) : (
        <p className="px-5 py-3 text-sm text-muted-foreground">
          Your account has no email address.
        </p>
      )}

      {email && notifications && (
        <Notifications email={email} on={notifications.on} canChange={notifications.canChange} />
      )}

      {EMAIL_CONFIRMATION && email && (
        <ConfirmEmailDialog
          userId={userId}
          address={email}
          open={confirming}
          onClose={() => setConfirming(false)}
        />
      )}
    </Section>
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
        'flex gap-3 items-start px-5 py-4 border-t border-stone-200 dark:border-stone-600 bg-muted/40',
        canChange && 'cursor-pointer',
      )}
    >
      <ui.Checkbox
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
