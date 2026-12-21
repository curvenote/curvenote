import type { dbGetLinkedAccountsByUserId } from './db.server';
import { useFetcher, type FetcherWithComponents } from 'react-router';
import type { GeneralError } from '@curvenote/scms-core';
import { AuthComponentMap, formatDatetime, ui } from '@curvenote/scms-core';
import { EllipsisVertical, Star, Unplug } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { logoHasName } from './providers';

type Account = Awaited<ReturnType<typeof dbGetLinkedAccountsByUserId>>[number];

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

/**
 * One linked account: who it is, when it was linked, and a menu to make it
 * the primary sign-in or unlink it. Unlinking asks first, and isn't offered for the primary
 * sign-in or the only one.
 */
export function UnlinkAccount({
  account,
  name,
  primary,
  locked,
  canMakePrimary,
  fetcher,
  busy,
  onSubmit,
}: {
  account: Account;
  name: string;
  primary: boolean;
  /** Why it can't be unlinked, or null if it can. */
  locked: string | null;
  canMakePrimary: boolean;
  fetcher: FetcherWithComponents<{
    ok?: boolean;
    provider?: string;
    error?: GeneralError | string;
  }>;
  busy: boolean;
  onSubmit?: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const primaryFetcher = useFetcher<{ ok?: boolean; error?: { message?: string } }>();
  const handledPrimary = useRef<unknown>(undefined);
  useEffect(() => {
    const result = primaryFetcher.state === 'idle' ? primaryFetcher.data : undefined;
    if (!result || handledPrimary.current === result) return;
    handledPrimary.current = result;
    if (result.ok) ui.toastSuccess(`${name} is your primary sign-in`);
    else
      ui.toastError('Couldn’t change your primary sign-in', { description: result.error?.message });
  }, [primaryFetcher.state, primaryFetcher.data, name]);
  // Unknown providers have no entry, whatever the map's type says.
  const Badge = (
    AuthComponentMap[account.provider] as (typeof AuthComponentMap)[string] | undefined
  )?.Badge;
  const handle = account.email ?? account.idAtProvider;

  return (
    <li className="flex gap-4 items-start px-5 py-4">
      <div className="flex-1 min-w-0">
        {/* A div: the provider badge renders a div, which can't sit inside a p. */}
        <div className="flex flex-wrap gap-2 items-center text-sm">
          {Badge && <Badge size={18} />}
          {!(Badge && logoHasName(account.provider)) && <span className="font-medium">{name}</span>}
          {primary && (
            <ui.Tag tone="primary">
              <Star data-icon="inline-start" aria-hidden /> Primary sign-in
            </ui.Tag>
          )}
        </div>
        {handle && <p className="font-mono text-xs truncate text-muted-foreground">{handle}</p>}
        {account.date_linked && (
          <p
            className="mt-2 text-xs text-muted-foreground"
            title={formatDatetime(account.date_linked)}
          >
            Linked {dateFormat.format(new Date(account.date_linked))}
          </p>
        )}
      </div>
      <ui.Menu>
        <ui.MenuTrigger asChild>
          <ui.Button
            variant="ghost"
            size="icon-sm"
            // Name the address or handle too: two Email rows would otherwise read the same.
            aria-label={handle ? `Actions for ${name}, ${handle}` : `Actions for ${name}`}
            disabled={busy || primaryFetcher.state !== 'idle'}
          >
            <EllipsisVertical />
          </ui.Button>
        </ui.MenuTrigger>
        <ui.MenuContent align="end" className="w-64">
          <ui.MenuItem
            disabled={!canMakePrimary}
            onSelect={() =>
              primaryFetcher.submit(
                { intent: 'make-primary', provider: account.provider },
                { method: 'post' },
              )
            }
            className="flex items-center"
          >
            <Star className="mr-3 size-4" /> Make primary sign-in
          </ui.MenuItem>
          <ui.MenuItem
            disabled={!!locked}
            onSelect={() => setConfirming(true)}
            className="flex items-center group/unlink"
          >
            <Unplug className="mr-3 transition-colors size-4 group-data-[highlighted]/unlink:text-destructive" />{' '}
            Unlink account
          </ui.MenuItem>
          {locked && <p className="px-4 py-1.5 text-xs text-muted-foreground">{locked}</p>}
        </ui.MenuContent>
      </ui.Menu>

      <ui.Dialog open={confirming} onOpenChange={setConfirming}>
        <ui.DialogContent>
          <ui.DialogHeader>
            <ui.DialogTitle>Unlink {name}?</ui.DialogTitle>
            <ui.DialogDescription>
              You won’t be able to sign in with {name} any more. You can link it again later.
            </ui.DialogDescription>
          </ui.DialogHeader>
          <ui.DialogFooter>
            <ui.Button variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </ui.Button>
            <ui.Button
              variant="destructive"
              onClick={() => {
                onSubmit?.();
                fetcher.submit(
                  { provider: account.provider, intent: 'unlink' },
                  { method: 'post' },
                );
                setConfirming(false);
              }}
            >
              Unlink account
            </ui.Button>
          </ui.DialogFooter>
        </ui.DialogContent>
      </ui.Dialog>
    </li>
  );
}
