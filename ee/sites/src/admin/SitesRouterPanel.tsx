import { useCallback, useEffect, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import { ui } from '@curvenote/scms-core';
import { Pencil, Trash2, TriangleAlert } from 'lucide-react';
import {
  SITES_ROUTER_CREATE_INTENT,
  SITES_ROUTER_DELETE_INTENT,
  SITES_ROUTER_LIST_INTENT,
  SITES_ROUTER_UPDATE_INTENT,
  domainCheckWarning,
  type SitesRouterListResult,
  type SitesRouterRow,
  type SitesRouterSaveResult,
} from './sitesRouterAdmin.js';
import { Input } from '@curvenote/design/input';
import { Spinner } from '@curvenote/design/spinner';

/** Toast a save or delete result, with the domain check as a warning; never blocks the save. */
function toastResult(result: SitesRouterSaveResult) {
  if ('error' in result) {
    ui.toastError(result.error.message);
    return;
  }
  if (result.deleted) {
    ui.toastSuccess(`Deleted /sites/${result.deleted}`);
    return;
  }
  if (!result.route) return;
  const { slug, check } = result.route;
  const warning = domainCheckWarning(check);
  if (warning) {
    ui.toastWarning(`Saved /sites/${slug}`, { description: warning });
  } else if (check.attached) {
    ui.toastSuccess(`Saved /sites/${slug}`, {
      description: `Goes to ${check.site.title} (${check.site.name})`,
    });
  }
}

/** Calls `onDone` once per finished request, with its result. */
function useSaveFetcher(onDone: (result: SitesRouterSaveResult) => void) {
  const fetcher = useFetcher<SitesRouterSaveResult>();
  const handled = useRef<unknown>(undefined);
  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    toastResult(fetcher.data);
    onDone(fetcher.data);
  }, [fetcher.state, fetcher.data, onDone]);
  return fetcher;
}

function RouteStatus({ row }: { row: SitesRouterRow }) {
  const warning = domainCheckWarning(row.check);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {row.check.attached ? (
        <div className="flex flex-wrap gap-x-2 gap-y-1 items-center">
          <a href={`/app/sites/${row.check.site.name}`} className="underline text-primary">
            {row.check.site.title}
          </a>
          <span className="font-mono text-xs text-muted-foreground">{row.check.site.name}</span>
          {row.check.isDefault && <ui.Badge variant="outline">default domain</ui.Badge>}
        </div>
      ) : (
        <ui.Badge variant="orange">Not configured</ui.Badge>
      )}
      {warning && (
        <p className="flex gap-1 items-center text-xs text-muted-foreground">
          <TriangleAlert className="w-3 h-3 text-warning shrink-0" aria-hidden />
          {warning}
        </p>
      )}
    </div>
  );
}

function RouteFields({ slug, domain }: { slug?: string; domain?: string }) {
  return (
    <>
      <Input
        name="slug"
        defaultValue={slug}
        placeholder="slug"
        aria-label="Slug"
        required
        className="h-8 font-mono"
      />
      <Input
        name="domain"
        defaultValue={domain}
        placeholder="lab.example.org"
        aria-label="Target domain"
        required
        className="h-8 font-mono"
      />
    </>
  );
}

function RouteRow({ row, onChanged }: { row: SitesRouterRow; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fetcher = useSaveFetcher((result) => {
    if ('success' in result) {
      setEditing(false);
      setConfirmDelete(false);
      onChanged();
    }
  });
  const busy = fetcher.state !== 'idle';
  // Until the list reloads without it, a deleted row offers nothing that would hit a missing route.
  const deleted = !!fetcher.data && 'success' in fetcher.data && !!fetcher.data.deleted;
  const link = `/sites/${row.slug}`;

  if (editing) {
    return (
      <tr className="border-b border-border">
        <td colSpan={3} className="py-2">
          <fetcher.Form method="post" className="flex flex-wrap gap-2 items-center">
            <input type="hidden" name="intent" value={SITES_ROUTER_UPDATE_INTENT} />
            <input type="hidden" name="currentSlug" value={row.slug} />
            <div className="flex flex-1 gap-2 min-w-64">
              <RouteFields slug={row.slug} domain={row.domain} />
            </div>
            <ui.Button type="submit" size="sm" disabled={busy}>
              {busy && <Spinner data-icon="inline-start" />}
              Save
            </ui.Button>
            <ui.Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </ui.Button>
          </fetcher.Form>
        </td>
      </tr>
    );
  }

  const actions = (
    <div className="flex gap-1 items-center">
      <ui.Button
        type="button"
        size="icon-xs"
        variant="ghost"
        aria-label={`Edit ${link}`}
        disabled={deleted}
        onClick={() => setEditing(true)}
      >
        <Pencil />
      </ui.Button>
      <ui.Button
        type="button"
        size="icon-xs"
        variant="ghost"
        aria-label={`Delete ${link}`}
        disabled={deleted}
        className="group"
        onClick={() => setConfirmDelete(true)}
      >
        <Trash2 className="group-hover:text-destructive group-focus-visible:text-destructive" />
      </ui.Button>
    </div>
  );

  return (
    <>
      <tr className="align-middle border-b border-border">
        <td className="py-2 pr-4 max-w-[13rem]">
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            title={link}
            className="block font-mono underline truncate"
          >
            {link}
          </a>
          <div title={row.domain} className="font-mono text-xs truncate text-muted-foreground">
            {row.domain}
          </div>
        </td>
        <td className="py-2 pr-4">
          <RouteStatus row={row} />
        </td>
        <td className="py-2">{actions}</td>
      </tr>
      <ui.SimpleDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${link}?`}
        description="Visitors to this link will get a 404. This can't be undone."
        footerButtons={[
          { label: 'Cancel', variant: 'outline', onClick: () => setConfirmDelete(false) },
          {
            label: busy ? 'Deleting…' : 'Delete route',
            variant: 'destructive',
            disabled: busy || deleted,
            onClick: () => {
              const fd = new FormData();
              fd.set('intent', SITES_ROUTER_DELETE_INTENT);
              fd.set('slug', row.slug);
              fetcher.submit(fd, { method: 'post' });
            },
          },
        ]}
      />
    </>
  );
}

function AddRouteForm({ onChanged }: { onChanged: () => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const fetcher = useSaveFetcher((result) => {
    if ('success' in result) {
      formRef.current?.reset();
      onChanged();
    }
  });
  return (
    <fetcher.Form ref={formRef} method="post" className="flex flex-wrap gap-2 items-center">
      <input type="hidden" name="intent" value={SITES_ROUTER_CREATE_INTENT} />
      <div className="flex flex-1 gap-2 min-w-64">
        <RouteFields />
      </div>
      <ui.Button type="submit" size="sm" disabled={fetcher.state !== 'idle'}>
        {fetcher.state !== 'idle' && <Spinner data-icon="inline-start" />}
        Add route
      </ui.Button>
    </fetcher.Form>
  );
}

/** Platform admin panel for `/sites/<slug>` redirects to a lab site on its own domain. */
export function SitesRouterPanel() {
  const list = useFetcher<SitesRouterListResult>();
  const { submit } = list;
  const onChanged = useCallback(() => {
    submit({ intent: SITES_ROUTER_LIST_INTENT }, { method: 'post' });
  }, [submit]);

  useEffect(() => {
    onChanged();
  }, [onChanged]);

  const result = list.data;
  const routes = result && 'routes' in result ? result.routes : undefined;

  return (
    <div className="space-y-3 md:col-span-2">
      <div>
        <p className="text-sm font-medium text-muted-foreground">Sites router</p>
        <p className="text-sm text-muted-foreground">
          <code className="font-mono text-xs">/sites/&lt;slug&gt;</code> on this workspace redirects
          to the target domain, keeping the rest of the path and the query string.
        </p>
      </div>
      {result && 'error' in result && (
        <ui.SimpleAlert type="error" message={result.error.message} />
      )}
      {!routes && !result && <p className="text-sm text-muted-foreground">Loading routes</p>}
      {routes && routes.length === 0 && (
        <p className="text-sm text-muted-foreground">No routes yet.</p>
      )}
      {routes && routes.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left border-b border-border text-muted-foreground">
                <th className="py-1.5 pr-4 font-medium">Route and target domain</th>
                <th className="py-1.5 pr-4 font-medium">Status</th>
                <th className="py-1.5 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {routes.map((row) => (
                <RouteRow key={row.slug} row={row} onChanged={onChanged} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <AddRouteForm onChanged={onChanged} />
    </div>
  );
}
