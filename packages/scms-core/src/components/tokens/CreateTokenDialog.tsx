import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useFetcher } from 'react-router';
import { AlertTriangle, Check, Copy, Info, Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn.js';
import * as ui from '../ui/index.js';
import {
  DEFAULT_EXPIRY,
  EXPIRIES,
  NAME_MAX,
  copyText,
  errorMessage,
  expiresAt,
  formatDay,
  normalizeName,
  type CreateTokenResponse,
  type Expiry,
  type Token,
} from './tokens.js';
import { AgentWarning } from './TokensHelp.js';
import { Input } from '@curvenote/design/input';
import { Label } from '@curvenote/design/label';

type CreateResponse = CreateTokenResponse;

/**
 * Making a token, in two steps in one dialog: its name and expiry, then the token itself,
 * shown once, with a copy button. There's no way back from the second step, and closing it
 * before copying asks once. It can't be closed while the token is being made, and once it has
 * closed nothing on the page holds the token any more.
 *
 * It posts `formAction: 'create'`, a `description` and an `expiry` to `action` (the current route
 * when not given), which answers with the token and its secret, or an error.
 */
export function CreateTokenDialog({
  open,
  onOpenChange,
  existing,
  onCreated,
  action,
  description = 'The token can do anything your account can, wherever it’s used.',
  duplicateMessage = 'You already have a token with this name. Choose a different one.',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The names already taken: a new token can't reuse one. */
  existing: string[];
  onCreated: (token: Token) => void;
  /** The route that makes the token. */
  action?: string;
  /** Under the title: what the token can do. */
  description?: ReactNode;
  /** Under the name, when it is already taken. */
  duplicateMessage?: string;
}) {
  const fetcher = useFetcher<CreateResponse>();
  const [created, setCreated] = useState<(Token & { token: string }) | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Each opening is a fresh form.
  const [round, setRound] = useState(0);
  const busy = fetcher.state !== 'idle';

  // Forget the token, here and in the fetcher, once the dialog has finished closing (not as it
  // starts to, or the details step would flash up while it fades out).
  const forget = () => {
    fetcher.reset();
    setCreated(null);
    setCopied(false);
    setConfirming(false);
    setError(null);
    setRound((r) => r + 1);
  };

  const data = fetcher.state === 'idle' ? fetcher.data : undefined;
  const handled = useRef<CreateResponse | null | undefined>(undefined);
  useEffect(() => {
    if (!data || handled.current === data) return;
    handled.current = data;
    if ('error' in data) {
      setError(errorMessage(data.error));
      ui.toastError('Couldn’t create the token');
      return;
    }
    setCreated(data);
    onCreated(data);
    ui.toastSuccess(`“${data.description}” created`, {
      description: 'Copy it now: you won’t see it again.',
    });
  }, [data, onCreated]);

  const step = created ? 'copy' : 'details';
  const close = (force = false) => {
    // Closing while the token is being made would lose it: it would arrive with nowhere to show.
    if (busy) return;
    if (step === 'copy' && !copied && !force) {
      setConfirming(true);
      return;
    }
    onOpenChange(false);
  };

  return (
    <ui.Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <ui.DialogContent
        // The token is on screen: a stray click outside shouldn't lose it.
        onPointerDownOutside={(e) => step === 'copy' && e.preventDefault()}
        onCloseAutoFocus={forget}
      >
        {step === 'details' || !created ? (
          <DetailsStep
            key={round}
            existing={existing}
            description={description}
            duplicateMessage={duplicateMessage}
            busy={busy}
            error={error}
            onCancel={() => onOpenChange(false)}
            onSubmit={(name, expiry) => {
              // The form stays on screen while the dialog fades out: a submit then would make a
              // token nobody sees.
              if (!open) return;
              setError(null);
              fetcher.submit(
                { formAction: 'create', description: name, expiry },
                { method: 'POST', action },
              );
            }}
          />
        ) : (
          <CopyStep
            created={created}
            copied={copied}
            onCopied={() => {
              setCopied(true);
              setConfirming(false);
            }}
            confirming={confirming}
            onKeepOpen={() => setConfirming(false)}
            onDone={close}
          />
        )}
      </ui.DialogContent>
    </ui.Dialog>
  );
}

function DetailsStep({
  existing,
  description,
  duplicateMessage,
  busy,
  error,
  onCancel,
  onSubmit,
}: {
  existing: string[];
  description: ReactNode;
  duplicateMessage: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (description: string, expiry: Expiry) => void;
}) {
  const nameId = useId();
  const expiryId = useId();
  const [name, setName] = useState('');
  const [expiry, setExpiry] = useState<Expiry>(DEFAULT_EXPIRY);
  // An empty name is only an error once they've tried to create the token.
  const [submitted, setSubmitted] = useState(false);

  const trimmed = name.trim();
  const empty = trimmed.length === 0;
  const duplicate = !empty && existing.some((n) => normalizeName(n) === normalizeName(trimmed));
  const ends = expiresAt(expiry);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (empty || duplicate || busy) return;
    onSubmit(trimmed, expiry);
  };

  return (
    <form onSubmit={submit} className="flex flex-col min-w-0" noValidate>
      <ui.DialogHeader>
        <ui.DialogTitle>Create a token</ui.DialogTitle>
        <ui.DialogDescription>{description}</ui.DialogDescription>
      </ui.DialogHeader>

      <div className="py-5 space-y-5">
        <div className="space-y-1.5">
          <div className="flex justify-between items-baseline">
            <Label htmlFor={nameId}>Name</Label>
            <span
              className={cn(
                'text-[11px] tabular-nums text-muted-foreground',
                name.length >= NAME_MAX && 'text-yellow',
              )}
            >
              {name.length}/{NAME_MAX}
            </span>
          </div>
          <Input
            id={nameId}
            autoFocus
            value={name}
            maxLength={NAME_MAX}
            disabled={busy}
            placeholder="e.g. GitHub Actions"
            aria-invalid={(submitted && empty) || duplicate ? true : undefined}
            aria-describedby={`${nameId}-help`}
            onChange={(e) => setName(e.target.value)}
          />
          <p id={`${nameId}-help`} className="text-xs text-muted-foreground">
            {submitted && empty ? (
              <span className="text-destructive">Give the token a name.</span>
            ) : duplicate ? (
              <span className="text-destructive">{duplicateMessage}</span>
            ) : (
              'Shown in your list of tokens and where the token is used. Don’t put secrets in it.'
            )}
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={expiryId}>Expiration</Label>
          <ui.Select value={expiry} onValueChange={(v) => setExpiry(v as Expiry)} disabled={busy}>
            <ui.SelectTrigger id={expiryId} className="w-full text-sm">
              <ui.SelectValue />
            </ui.SelectTrigger>
            <ui.SelectContent>
              {EXPIRIES.map((e) => (
                <ui.SelectItem key={e.value} value={e.value} className="text-sm">
                  {e.label}
                  {e.value === DEFAULT_EXPIRY && (
                    <span className="ml-1.5 text-muted-foreground">(recommended)</span>
                  )}
                </ui.SelectItem>
              ))}
            </ui.SelectContent>
          </ui.Select>
          {ends ? (
            <p className="text-xs text-muted-foreground">
              Expires on <span className="text-foreground">{formatDay(ends)}</span>. You can make a
              new token before then.
            </p>
          ) : (
            <p className="flex gap-1.5 text-xs text-yellow">
              <AlertTriangle className="mt-px size-3.5 shrink-0" />A token that never expires stays
              valid until you revoke it. Prefer an expiry.
            </p>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="px-3 py-2 text-sm border border-destructive/40 bg-destructive/5 text-destructive"
          >
            {error}
          </div>
        )}
      </div>

      <ui.DialogFooter className="mt-4 flex-wrap items-center">
        <ui.Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={busy}>
          Cancel
        </ui.Button>
        <ui.Button
          type="submit"
          size="sm"
          disabled={busy || duplicate || (submitted && empty)}
          className="min-w-28"
        >
          {busy ? (
            <>
              <Loader2 className="animate-spin" /> Creating token
            </>
          ) : (
            'Create token'
          )}
        </ui.Button>
      </ui.DialogFooter>
    </form>
  );
}

function CopyStep({
  created,
  copied,
  onCopied,
  confirming,
  onKeepOpen,
  onDone,
}: {
  created: Token & { token: string };
  copied: boolean;
  onCopied: () => void;
  confirming: boolean;
  onKeepOpen: () => void;
  onDone: (force?: boolean) => void;
}) {
  const { token: secret } = created;
  const field = useRef<HTMLDivElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);

  useEffect(() => copyButton.current?.focus(), []);

  const selectAll = () => {
    if (!field.current) return;
    const range = document.createRange();
    range.selectNodeContents(field.current);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  const copy = () =>
    copyText(secret).then(
      () => {
        onCopied();
        ui.toastSuccess('Token copied');
      },
      () => ui.toastError('Couldn’t copy. Select the text and copy it yourself.'),
    );

  return (
    <div className="flex flex-col min-w-0 min-h-0">
      <ui.DialogHeader>
        <ui.DialogTitle>Copy your token</ui.DialogTitle>
        <ui.DialogDescription className="sr-only">
          “{created.description}” is ready to copy.
        </ui.DialogDescription>
      </ui.DialogHeader>

      <div className="py-5 space-y-4 min-h-0">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Name</dt>
          <dd className="min-w-0 font-medium truncate">{created.description}</dd>
          <dt className="text-muted-foreground">Expires</dt>
          <dd>{created.date_expires ? formatDay(created.date_expires) : 'Never'}</dd>
        </dl>

        <p className="text-sm">
          This is the only time you will see your token,{' '}
          <span className="font-semibold">copy it now</span>. Keep it somewhere safe, like a
          password manager or your CI’s secrets.
        </p>

        <div className="relative border group border-border">
          <div
            ref={field}
            onClick={selectAll}
            aria-label="Your new token"
            className="ph-no-capture cursor-text bg-muted/40 px-3 py-2.5 font-mono text-xs leading-relaxed break-all select-all"
          >
            {secret}
          </div>
          <span className="absolute top-1.5 right-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <IconCopyButton text={secret} onCopied={onCopied} />
          </span>
        </div>

        <AgentWarning />
      </div>

      <ui.DialogFooter className="mt-4 flex-wrap items-center">
        {confirming ? (
          <>
            <p role="alert" className="mr-auto text-xs text-yellow">
              You haven’t copied the token. Close anyway?
            </p>
            <ui.Button type="button" variant="outline" size="sm" onClick={onKeepOpen}>
              Keep open
            </ui.Button>
            <ui.Button type="button" variant="destructive" size="sm" onClick={() => onDone(true)}>
              Close
            </ui.Button>
          </>
        ) : copied ? (
          <ui.Button type="button" size="sm" onClick={() => onDone()}>
            Close
          </ui.Button>
        ) : (
          <>
            <p className="flex gap-1.5 items-center mr-auto text-xs text-muted-foreground">
              <Info className="size-3.5" /> Copy the token before you close this.
            </p>
            <ui.Button type="button" variant="outline" size="sm" onClick={() => onDone()}>
              Close
            </ui.Button>
            <ui.Button ref={copyButton} type="button" size="sm" onClick={copy}>
              Copy
            </ui.Button>
          </>
        )}
      </ui.DialogFooter>
    </div>
  );
}

/** The copy button on the token itself: a check for two seconds, a toast and a live region. */
function IconCopyButton({ text, onCopied }: { text: string; onCopied: () => void }) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await copyText(text);
      setDone(true);
      onCopied();
      ui.toastSuccess('Token copied');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setDone(false), 2000);
    } catch {
      ui.toastError('Couldn’t copy. Select the text and copy it yourself.');
    }
  };

  const Icon = done ? Check : Copy;
  return (
    <ui.SimpleTooltip title="Copy token">
      <ui.Button
        type="button"
        size="icon-sm"
        variant="ghost"
        onClick={copy}
        aria-label="Copy token"
        className={cn('border shadow-sm border-border bg-background', done && 'text-success')}
      >
        <Icon />
        <span className="sr-only" aria-live="polite">
          {done ? 'Copied' : ''}
        </span>
      </ui.Button>
    </ui.SimpleTooltip>
  );
}
