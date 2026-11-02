import { useCallback, useEffect, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import { EllipsisVertical, KeyRound, Trash2 } from 'lucide-react';
import { cn, ui, useHydrated } from '@curvenote/scms-core';
import type { action } from './route';
import {
  errorMessage,
  formatDay,
  formatTime,
  relative,
  relativeCell,
  statusOf,
  type Token,
} from './tokens';

const th =
  'px-3 py-2.5 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase';

/** Tokens, one row each: name, created, last used, expires, and a menu to revoke. */
export function TokenTable({
  tokens,
  fresh,
}: {
  tokens: Token[];
  /** The token just made, tagged New until the page is left. */
  fresh: string | null;
}) {
  return (
    <div className="overflow-x-auto border border-border">
      {/* Fixed columns, so the live and expired tables line up. */}
      <table className="w-full text-sm border-collapse table-fixed">
        <thead className="border-b border-border bg-muted/40">
          <tr>
            <th className={th}>Name</th>
            <th className={cn(th, 'hidden w-32 sm:table-cell')}>Created</th>
            <th className={cn(th, 'hidden w-32 sm:table-cell')}>Last used</th>
            <th className={cn(th, 'w-28 sm:w-32')}>Expires</th>
            <th className="w-12">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {tokens.map((t) => (
            <TokenRow key={t.id} token={t} fresh={t.id === fresh} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * One token, with its own fetcher to revoke it, so revoking several at once keeps each request
 * and its answer apart. The row stays, dimmed, until the page's data comes back without it: the
 * answer arrives before then, so the row is still here to say how it went.
 */
function TokenRow({ token, fresh }: { token: Token; fresh: boolean }) {
  const expired = statusOf(token) === 'expired';
  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== 'idle';
  const [confirming, setConfirming] = useState(false);

  const remove = useCallback(
    () => fetcher.submit({ formAction: 'delete', tokenId: token.id }, { method: 'POST' }),
    [fetcher, token.id],
  );

  const handled = useRef<typeof fetcher.data>(undefined);
  useEffect(() => {
    const result = fetcher.data;
    if (!result || handled.current === result) return;
    handled.current = result;
    if ('count' in result && result.count > 0) {
      ui.toastSuccess(`“${token.description}” ${expired ? 'deleted' : 'revoked'}`);
    } else {
      ui.toastError(`Couldn’t remove “${token.description}”`, {
        description: 'error' in result ? errorMessage(result.error) : undefined,
        action: { label: 'Try again', onClick: remove },
      });
    }
  }, [fetcher.data, token.description, expired, remove]);

  return (
    <tr
      aria-busy={busy || undefined}
      className={cn(
        'border-b transition-colors border-border last:border-b-0 hover:bg-muted/40',
        fresh && 'bg-primary/5 hover:bg-primary/10',
        busy && 'opacity-50',
      )}
    >
      <td className="px-3 py-3">
        <div className="flex gap-2 items-center min-w-0">
          <KeyRound
            className={cn(
              'hidden size-4 shrink-0 sm:block',
              expired ? 'text-muted-foreground/50' : 'text-muted-foreground',
            )}
          />
          <span className={cn('truncate font-medium', expired && 'text-muted-foreground')}>
            {token.description}
          </span>
          {fresh && (
            <span className="bg-primary px-1.5 py-px text-[10px] font-semibold tracking-wide text-primary-foreground uppercase">
              New
            </span>
          )}
        </div>
        <span className="block mt-0.5 text-xs text-muted-foreground sm:hidden">
          {token.last_used ? (
            <When iso={token.last_used}>Used {relative(token.last_used)}</When>
          ) : (
            'Never used'
          )}
        </span>
      </td>
      <td className="hidden px-3 py-3 whitespace-nowrap text-muted-foreground sm:table-cell">
        <When iso={token.date_created}>{formatDay(token.date_created)}</When>
      </td>
      <td className="hidden px-3 py-3 whitespace-nowrap sm:table-cell">
        {token.last_used ? (
          <When iso={token.last_used}>{relativeCell(token.last_used)}</When>
        ) : (
          <span className="text-muted-foreground">Never used</span>
        )}
      </td>
      <td className="px-2 py-3 whitespace-nowrap sm:px-3">
        <Expires token={token} />
      </td>
      <td className="px-2 py-3 text-right">
        <ui.Menu>
          <ui.MenuTrigger asChild>
            <ui.Button
              variant="ghost"
              size="icon-sm"
              disabled={busy}
              aria-label={`Actions for “${token.description}”`}
            >
              <EllipsisVertical />
            </ui.Button>
          </ui.MenuTrigger>
          <ui.MenuContent align="end" className="w-auto min-w-44">
            <ui.MenuItem
              // An expired token does nothing any more: it goes without asking.
              onSelect={expired ? remove : () => setConfirming(true)}
              className="flex gap-2 items-center group/revoke"
            >
              <Trash2 className="transition-colors size-4 group-data-[highlighted]/revoke:text-destructive" />
              {expired ? 'Delete token' : 'Revoke token'}
            </ui.MenuItem>
          </ui.MenuContent>
        </ui.Menu>
        <RevokeDialog
          token={token}
          open={confirming}
          onOpenChange={setConfirming}
          onRevoke={() => {
            setConfirming(false);
            remove();
          }}
        />
      </td>
    </tr>
  );
}

/**
 * A date with its exact time in a tooltip. Dates arrive as ISO strings and are put into words
 * in the browser, in its time zone and against its clock: the server's would differ, and the
 * page would not hydrate cleanly.
 */
function When({ iso, children }: { iso: string; children: React.ReactNode }) {
  const hydrated = useHydrated();
  if (!hydrated) return <time dateTime={iso} />;
  return (
    <ui.SimpleTooltip title={formatTime(iso)}>
      <time dateTime={iso} className="cursor-default">
        {children}
      </time>
    </ui.SimpleTooltip>
  );
}

function Expires({ token }: { token: Token }) {
  const status = statusOf(token);
  if (!token.date_expires)
    return (
      <ui.SimpleTooltip title="Valid until revoked">
        <span className="inline-flex items-center gap-1.5 cursor-default text-muted-foreground">
          <span className="rounded-full size-1.5 bg-destructive" aria-hidden />
          Never
        </span>
      </ui.SimpleTooltip>
    );
  if (status === 'expired')
    return (
      <When iso={token.date_expires}>
        <span className="font-medium text-destructive">Expired</span>
      </When>
    );
  return (
    <When iso={token.date_expires}>
      <span
        className={cn(
          'inline-flex items-center gap-1.5',
          status === 'expiring' && 'font-medium text-amber-700 dark:text-amber-400',
        )}
      >
        {status === 'expiring' && <span className="rounded-full size-1.5 bg-amber-500" />}
        {relativeCell(token.date_expires)}
      </span>
    </When>
  );
}

/** "Revoke …?": the only red button on the page. */
function RevokeDialog({
  token,
  open,
  onOpenChange,
  onRevoke,
}: {
  token: Token;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRevoke: () => void;
}) {
  const revokeButton = useRef<HTMLButtonElement>(null);
  return (
    <ui.Dialog open={open} onOpenChange={onOpenChange}>
      <ui.DialogContent
        className="sm:max-w-md"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          revokeButton.current?.focus();
        }}
      >
        <ui.DialogHeader>
          <ui.DialogTitle>Revoke “{token.description}”?</ui.DialogTitle>
          <ui.DialogDescription>Created {formatDay(token.date_created)}</ui.DialogDescription>
        </ui.DialogHeader>
        <p className="text-sm">
          Anything using this token stops working straight away: scripts, CI and the CLI wherever
          it’s set. This can’t be undone.
        </p>
        <ui.DialogFooter>
          <ui.Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </ui.Button>
          <ui.Button variant="destructive" size="sm" ref={revokeButton} onClick={onRevoke}>
            Revoke token
          </ui.Button>
        </ui.DialogFooter>
      </ui.DialogContent>
    </ui.Dialog>
  );
}
