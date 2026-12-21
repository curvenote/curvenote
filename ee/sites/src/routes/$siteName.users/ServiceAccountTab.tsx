import { useCallback, useEffect, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import { KeyRound, Plus, Trash2 } from 'lucide-react';
import { ui, useHydrated, userTokens, type GeneralError } from '@curvenote/scms-core';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@curvenote/design/empty';
import { RadioGroup, RadioGroupItem } from '@curvenote/design/radio-group';
import { Spinner } from '@curvenote/design/spinner';
import {
  SERVICE_ACCOUNT_ROLES,
  SERVICE_ACCOUNT_ROLE_HELP,
  SITE_ROLE_LABELS,
  type ServiceAccountRole,
} from '../../siteRoles.js';

const { CreateTokenDialog, TokenTable, TokensHelp, errorMessage, statusOf } = userTokens;
type Token = userTokens.Token;

export interface ServiceAccountData {
  user: {
    id: string;
    display_name: string | null;
    role: ServiceAccountRole | null;
    date_created: string;
  } | null;
  tokens: Token[];
}

export interface ServiceAccountPermissions {
  canRead: boolean;
  canCreate: boolean;
  canDelete: boolean;
  canCreateTokens: boolean;
  canDeleteTokens: boolean;
}

type AccountResult = { ok: true } | { error: GeneralError };

/**
 * Users & Access › Service accounts. With none, an empty state says what one is for and offers to
 * make one. With one, its name and role, then its tokens exactly as Settings › API tokens shows
 * yours: the same table, create dialog, expired tokens apart, and help. Everything posts to
 * `action`, the service account's own route.
 */
export function ServiceAccountTab({
  site,
  action,
  serviceAccount,
  permissions,
  defaultName,
  apiUrl,
}: {
  site: string;
  action: string;
  serviceAccount: ServiceAccountData | null;
  permissions: ServiceAccountPermissions;
  defaultName: string;
  apiUrl: string;
}) {
  if (!permissions.canRead || !serviceAccount) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <KeyRound />
          </EmptyMedia>
          <EmptyTitle>Service accounts</EmptyTitle>
          <EmptyDescription>
            You can’t see this site’s service account. Ask one of its Admins.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  if (!serviceAccount.user) {
    return (
      <NoAccount site={site} action={action} canCreate={permissions.canCreate} name={defaultName} />
    );
  }
  return (
    <Account
      site={site}
      action={action}
      account={serviceAccount.user}
      tokens={serviceAccount.tokens}
      permissions={permissions}
      apiUrl={apiUrl}
    />
  );
}

/** Says how an account change went, as soon as the answer arrives. */
function useAccountChange(success: string, onSuccess?: () => void) {
  const fetcher = useFetcher<AccountResult>();
  const handled = useRef<AccountResult | undefined>(undefined);
  useEffect(() => {
    const result = fetcher.data;
    if (!result || handled.current === result) return;
    handled.current = result;
    if ('error' in result) {
      ui.toastError('Couldn’t change the service account', {
        description: errorMessage(result.error),
      });
      return;
    }
    ui.toastSuccess(success);
    onSuccess?.();
  }, [fetcher.data, success, onSuccess]);
  return fetcher;
}

function NoAccount({
  site,
  action,
  canCreate,
  name,
}: {
  site: string;
  action: string;
  canCreate: boolean;
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<ServiceAccountRole>('SUBMITTER');
  const close = useCallback(() => setOpen(false), []);
  const fetcher = useAccountChange(`${name} created`, close);
  const busy = fetcher.state !== 'idle';

  return (
    <>
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <KeyRound />
          </EmptyMedia>
          <EmptyTitle>No service account yet</EmptyTitle>
          <EmptyDescription>
            A service account lets a script or a pipeline submit to {site} without a person signing
            in.
          </EmptyDescription>
        </EmptyHeader>
        {canCreate && (
          <EmptyContent>
            <ui.Button onClick={() => setOpen(true)}>
              <Plus data-icon="inline-start" /> New service account
            </ui.Button>
          </EmptyContent>
        )}
      </Empty>

      <ui.Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <ui.DialogContent className="sm:max-w-md">
          <ui.DialogHeader>
            <ui.DialogTitle>New service account</ui.DialogTitle>
            <ui.DialogDescription>
              {name}. Its tokens act as it, with its role on {site}.
            </ui.DialogDescription>
          </ui.DialogHeader>
          <RadioGroup
            value={role}
            onValueChange={(v) => setRole(v as ServiceAccountRole)}
            className="py-2"
          >
            {SERVICE_ACCOUNT_ROLES.map((r) => (
              <label key={r} className="flex gap-3 items-start cursor-pointer">
                <RadioGroupItem value={r} className="mt-0.5" />
                <span>
                  <span className="block text-sm font-medium">{SITE_ROLE_LABELS[r]}</span>
                  <span className="block text-xs text-muted-foreground">
                    {SERVICE_ACCOUNT_ROLE_HELP[r]}
                  </span>
                </span>
              </label>
            ))}
          </RadioGroup>
          <ui.DialogFooter>
            <ui.Button variant="outline" size="sm" onClick={close} disabled={busy}>
              Cancel
            </ui.Button>
            <ui.Button
              size="sm"
              disabled={busy}
              onClick={() =>
                fetcher.submit({ formAction: 'create-account', role }, { method: 'POST', action })
              }
            >
              {busy && <Spinner data-icon="inline-start" />}
              Create service account
            </ui.Button>
          </ui.DialogFooter>
        </ui.DialogContent>
      </ui.Dialog>
    </>
  );
}

function Account({
  site,
  action,
  account,
  tokens: allTokens,
  permissions,
  apiUrl,
}: {
  site: string;
  action: string;
  account: NonNullable<ServiceAccountData['user']>;
  tokens: Token[];
  permissions: ServiceAccountPermissions;
  apiUrl: string;
}) {
  const hydrated = useHydrated();
  const name = account.display_name ?? 'Service account';
  const roleLabel = account.role ? SITE_ROLE_LABELS[account.role] : 'No role';
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const onCreated = useCallback((token: Token) => setFresh(token.id), []);
  const closeDelete = useCallback(() => setDeleting(false), []);
  const remover = useAccountChange(`${name} deleted`, closeDelete);

  // All the expired tokens go in one request, from here: the button leaves with the tokens.
  const sweeper = useFetcher<userTokens.DeleteTokensResponse>();
  const sweeping = new Set(sweeper.formData?.getAll('tokenId').map(String));
  const tokens = allTokens.filter((t) => !sweeping.has(t.id));
  const live = tokens.filter((t) => statusOf(t) !== 'expired');
  const expired = tokens.filter((t) => statusOf(t) === 'expired');
  const swept = useRef<typeof sweeper.data>(undefined);
  useEffect(() => {
    const result = sweeper.state === 'idle' ? sweeper.data : undefined;
    if (!result || swept.current === result) return;
    swept.current = result;
    if ('count' in result && result.count > 0) {
      ui.toastSuccess(
        result.count === 1 ? '1 expired token deleted' : `${result.count} expired tokens deleted`,
      );
    } else {
      ui.toastError('Couldn’t delete the expired tokens', {
        description: 'error' in result ? errorMessage(result.error) : undefined,
      });
    }
  }, [sweeper.state, sweeper.data]);
  const deleteExpired = () => {
    const form = new FormData();
    form.set('formAction', 'delete');
    for (const t of expired) form.append('tokenId', t.id);
    sweeper.submit(form, { method: 'POST', action });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-4 items-center p-4 border">
        <div className="flex justify-center items-center border size-10 border-border bg-muted/40">
          <KeyRound className="size-5 text-muted-foreground" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="flex gap-2 items-center font-medium">
            <span className="truncate">{name}</span>
            <ui.Badge variant="outline">{roleLabel}</ui.Badge>
          </p>
          <p className="text-sm text-muted-foreground">
            Acts on {site} as {roleLabel === 'Admin' ? 'an' : 'a'} {roleLabel}.{' '}
            {live.length === 1 ? '1 active token' : `${live.length} active tokens`}
            {hydrated && <>. Created {userTokens.formatDay(account.date_created)}</>}.
          </p>
        </div>
        <div className="flex gap-2">
          {permissions.canDelete && (
            <ui.Button variant="outline" className="group/delete" onClick={() => setDeleting(true)}>
              <Trash2
                data-icon="inline-start"
                className="transition-colors group-hover/delete:text-destructive group-focus-visible/delete:text-destructive"
              />
              Delete service account
            </ui.Button>
          )}
          {permissions.canCreateTokens && live.length > 0 && (
            <ui.Button onClick={() => setCreating(true)}>
              <Plus data-icon="inline-start" /> Create token
            </ui.Button>
          )}
        </div>
      </div>

      {live.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <KeyRound />
            </EmptyMedia>
            <EmptyTitle>No tokens yet</EmptyTitle>
            <EmptyDescription>
              Make one for each script, pipeline or CI job that submits to {site}.
            </EmptyDescription>
          </EmptyHeader>
          {permissions.canCreateTokens && (
            <EmptyContent>
              <ui.Button onClick={() => setCreating(true)}>
                <Plus data-icon="inline-start" /> Create token
              </ui.Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <TokenTable
          tokens={live}
          fresh={fresh}
          action={action}
          canRevoke={permissions.canDeleteTokens}
        />
      )}

      {expired.length > 0 && (
        <section>
          <div className="flex gap-4 justify-between items-center mb-3">
            <h2 className="text-base font-semibold">Expired</h2>
            {permissions.canDeleteTokens && (
              <ui.Button
                variant="outline"
                size="sm"
                onClick={deleteExpired}
                disabled={sweeper.state !== 'idle'}
                className="group/delete"
              >
                <Trash2 className="transition-colors group-hover/delete:text-destructive group-focus-visible/delete:text-destructive" />{' '}
                Delete expired tokens
              </ui.Button>
            )}
          </div>
          <TokenTable
            tokens={expired}
            fresh={null}
            action={action}
            canRevoke={permissions.canDeleteTokens}
          />
        </section>
      )}

      <TokensHelp apiUrl={apiUrl} />

      <CreateTokenDialog
        open={creating}
        onOpenChange={setCreating}
        existing={allTokens.map((t) => t.description)}
        onCreated={onCreated}
        action={action}
        description={`The token acts as ${name}: it can do anything ${roleLabel === 'Admin' ? 'an' : 'a'} ${roleLabel} can on ${site}.`}
        duplicateMessage="The service account already has a token with this name. Choose a different one."
      />

      <ui.Dialog
        open={deleting}
        onOpenChange={(next) => remover.state === 'idle' && setDeleting(next)}
      >
        <ui.DialogContent className="sm:max-w-md">
          <ui.DialogHeader>
            <ui.DialogTitle>Delete {name}?</ui.DialogTitle>
            <ui.DialogDescription>
              {live.length === 1 ? '1 active token' : `${live.length} active tokens`}
            </ui.DialogDescription>
          </ui.DialogHeader>
          <p className="text-sm">
            Its tokens are revoked straight away, so anything using them stops working: scripts,
            pipelines and CI. You can make a new service account afterwards, with new tokens.
          </p>
          <ui.DialogFooter>
            <ui.Button
              variant="outline"
              size="sm"
              onClick={closeDelete}
              disabled={remover.state !== 'idle'}
            >
              Cancel
            </ui.Button>
            <ui.Button
              variant="destructive"
              size="sm"
              disabled={remover.state !== 'idle'}
              onClick={() =>
                remover.submit({ formAction: 'delete-account' }, { method: 'POST', action })
              }
            >
              {remover.state !== 'idle' && <Spinner data-icon="inline-start" />}
              Delete service account
            </ui.Button>
          </ui.DialogFooter>
        </ui.DialogContent>
      </ui.Dialog>
    </div>
  );
}
