import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Info, Loader2, MailCheck } from 'lucide-react';
import { cn, ui } from '@curvenote/scms-core';
import { sendFakeCode, updateBrowserProfile, useBrowserProfile } from './browser-profile';
import { relative } from './profile';

const LENGTH = 6;
const RESEND_AFTER = 30;
const EXPIRES_AFTER = 15 * 60 * 1000;

/**
 * Confirm the address: we've sent a 6-digit code; type or paste it.
 *
 * A preview, switched off (`EMAIL_CONFIRMATION`): nothing is sent. The code is made in the browser
 * and shown in the dialog, and a right code marks the address confirmed in this browser only
 * (`browser-profile.ts`).
 */
export function ConfirmEmailDialog({
  userId,
  address,
  open,
  onClose,
}: {
  userId: string;
  address: string;
  open: boolean;
  onClose: () => void;
}) {
  const local = useBrowserProfile(userId);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setCode('');
    setError(null);
    setNow(Date.now());
    // Tick the resend countdown while the dialog is open.
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [open]);

  const sentAt = local.codeSentAt ? new Date(local.codeSentAt).getTime() : 0;
  const wait = Math.max(0, RESEND_AFTER - Math.floor((now - sentAt) / 1000));
  const expired = now - sentAt > EXPIRES_AFTER;

  const check = (value: string) => {
    if (value.length !== LENGTH || busy) return;
    setBusy(true);
    setError(null);
    setTimeout(() => {
      setBusy(false);
      if (expired) {
        setError('That code has expired. Send a new code and use the one in the new email.');
        setCode('');
      } else if (value === local.code) {
        updateBrowserProfile(userId, {
          confirmed: address,
          code: undefined,
          codeSentAt: undefined,
        });
        ui.toastSuccess(`${address} confirmed`);
        onClose();
      } else {
        setError('That code doesn’t match. Check the latest email, or send a new code.');
        setCode('');
        input.current?.focus();
      }
    }, 400);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    check(code);
  };

  return (
    <ui.Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <ui.DialogContent className="max-w-md">
        <form onSubmit={submit} noValidate className="grid gap-4">
          <ui.DialogHeader>
            <ui.DialogTitle>Confirm your email</ui.DialogTitle>
            <ui.DialogDescription>
              We sent a {LENGTH}-digit code to <span className="text-foreground">{address}</span>
              {local.codeSentAt && <> {relative(local.codeSentAt)}</>}.
            </ui.DialogDescription>
          </ui.DialogHeader>
          <div className="space-y-3">
            <div className="flex gap-3 items-center">
              <MailCheck className="size-5 shrink-0 text-muted-foreground" />
              <input
                ref={input}
                autoFocus
                inputMode="numeric"
                autoComplete="one-time-code"
                aria-label="Confirmation code"
                aria-invalid={!!error || undefined}
                value={code}
                disabled={busy}
                maxLength={LENGTH}
                placeholder={'·'.repeat(LENGTH)}
                onChange={(e) => {
                  const next = e.target.value.replace(/\D/g, '').slice(0, LENGTH);
                  setCode(next);
                  setError(null);
                  if (next.length === LENGTH) check(next);
                }}
                className={cn(
                  'h-12 w-full rounded-md border border-input bg-white px-3 text-center font-mono text-2xl tracking-[0.5em] shadow-xs outline-none focus-visible:ring-1 focus-visible:ring-ring dark:bg-input/30',
                  error && 'border-destructive',
                )}
              />
            </div>
            <p role={error ? 'alert' : undefined} className="text-xs text-muted-foreground">
              {error ? (
                <span className="text-destructive">{error}</span>
              ) : expired ? (
                <span className="text-amber-700 dark:text-amber-400">
                  That code has expired. Send a new one.
                </span>
              ) : (
                'The code works for 15 minutes. It may take a minute to arrive.'
              )}
            </p>
            {/* The preview shows the code, since no email is sent. */}
            <p className="flex gap-1.5 items-start px-3 py-2 text-xs rounded-sm border border-dashed border-stone-300 text-muted-foreground">
              <Info className="mt-px size-3.5 shrink-0" />
              <span>
                Not connected yet: no email is sent. The code is{' '}
                <code className="font-mono text-foreground">{local.code}</code>.
              </span>
            </p>
          </div>
          <ui.DialogFooter className="items-center sm:justify-between">
            <ui.Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={wait > 0 || busy}
              onClick={() => {
                sendFakeCode(userId);
                setNow(Date.now());
                ui.toastSuccess(`New code sent to ${address}`);
              }}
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
              <ui.Button type="submit" size="sm" disabled={code.length !== LENGTH || busy}>
                {busy && <Loader2 className="animate-spin" />} Confirm
              </ui.Button>
            </div>
          </ui.DialogFooter>
        </form>
      </ui.DialogContent>
    </ui.Dialog>
  );
}
