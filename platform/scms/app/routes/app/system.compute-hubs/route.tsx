import type { Route } from './+types/route';
import type { ShouldRevalidateFunctionArgs } from 'react-router';
import { data, Link, useFetcher } from 'react-router';
import { useState } from 'react';
import { Cpu, EllipsisVertical, Pencil, Plus, Server, Trash2 } from 'lucide-react';
import { compute, requireScopes, withAppSystemContext } from '@curvenote/scms-server';
import {
  COMPUTE_HUB_KIND_LABEL,
  ComputeHubHealth,
  FrameHeader,
  PageFrame,
  cn,
  getBrandingFromMetaMatches,
  joinPageTitle,
  ui,
  scopes,
  type ComputeHubDTO,
} from '@curvenote/scms-core';
import {
  actionAddSite,
  actionCheckHealth,
  actionCreateHub,
  actionDeleteHub,
  actionRemoveSite,
  actionUpdateHub,
} from './actionHelpers.server';
import { ComputeHubForm, useHubFeedback, type HubResponse } from './ComputeHubForm';

/** A site a hub is attached to, and what on it uses the hub: `The site` or kinds' names. */
type HubSite = { id: string; name: string; title: string; usedBy: string[] };
type SiteOption = { id: string; title: string; computeEnabled: boolean };

const COMPUTE_HUB_INTENTS = [
  'check-health',
  'create',
  'update',
  'delete',
  'add-site',
  'remove-site',
];

export async function loader(args: Route.LoaderArgs) {
  await withAppSystemContext(args, [scopes.system.computeHubs.read], { redirectTo: '/app' });
  const [hubs, sites] = await Promise.all([
    compute.dbListComputeHubs(),
    compute.dbListSitesForComputeHubs(),
  ]);
  return {
    hubs: hubs.map(({ site_access, sites: uses, ...hub }) => ({
      hub: compute.formatComputeHubDTO(hub),
      sites: site_access.map(({ site }): HubSite => ({
        ...site,
        usedBy: uses
          .filter((use) => use.site_id === site.id)
          .map((use) => use.kind?.name ?? 'The site'),
      })),
    })),
    sites: sites.map((site): SiteOption => ({
      id: site.id,
      title: site.title,
      computeEnabled: (site.data as { computeEnabled?: boolean } | null)?.computeEnabled === true,
    })),
  };
}

export async function action(args: Route.ActionArgs) {
  const ctx = await withAppSystemContext(args, []);
  const formData = await args.request.formData();
  // Every intent changes the registry or calls a hub, so each asks for the manage scope;
  // an unknown intent keeps its 400
  const intent = String(formData.get('intent'));
  if (COMPUTE_HUB_INTENTS.includes(intent)) {
    requireScopes(ctx.user, [scopes.system.computeHubs.manage]);
  }
  switch (intent) {
    case 'check-health':
      return actionCheckHealth(formData);
    case 'create':
      return actionCreateHub(ctx.user.id, formData);
    case 'update':
      return actionUpdateHub(ctx.user.id, formData);
    case 'delete':
      return actionDeleteHub(ctx.user.id, formData);
    case 'add-site':
      return actionAddSite(ctx.user.id, formData);
    case 'remove-site':
      return actionRemoveSite(ctx.user.id, formData);
    default:
      return data({ error: { type: 'general', message: 'Invalid intent' } }, { status: 400 });
  }
}

/** A health check changes nothing, so it doesn't reload the hubs. */
export function shouldRevalidate({
  formData,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (formData?.get('intent') === 'check-health') return false;
  return defaultShouldRevalidate;
}

export const meta: Route.MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('Compute Hubs', 'System Administration', branding.title) }];
};

/** Asks in the page, not with `window.confirm`, before a removal goes ahead. */
function RemoveDialog({
  open,
  onOpenChange,
  title,
  message,
  confirmLabel,
  onRemove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  message: string;
  confirmLabel: string;
  onRemove: () => void;
}) {
  return (
    <ui.Dialog open={open} onOpenChange={onOpenChange}>
      <ui.DialogContent className="max-w-md">
        <ui.DialogHeader>
          <ui.DialogTitle>{title}</ui.DialogTitle>
          <ui.DialogDescription>{message}</ui.DialogDescription>
        </ui.DialogHeader>
        <ui.DialogFooter>
          <ui.Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </ui.Button>
          <ui.Button
            variant="destructive"
            onClick={() => {
              onOpenChange(false);
              onRemove();
            }}
          >
            {confirmLabel}
          </ui.Button>
        </ui.DialogFooter>
      </ui.DialogContent>
    </ui.Dialog>
  );
}

/** Registers a hub, or edits one, in a dialog. */
function HubDialog({
  hub,
  sites = 0,
  open,
  onOpenChange,
}: {
  hub?: ComputeHubDTO;
  sites?: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <ui.Dialog open={open} onOpenChange={onOpenChange}>
      <ui.DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <ui.DialogHeader>
          <ui.DialogTitle>{hub ? `Edit ${hub.title}` : 'Register a hub'}</ui.DialogTitle>
          <ui.DialogDescription>
            {hub
              ? sites > 0
                ? `Changes reach every site this hub is on (${sites}) as soon as you save.`
                : 'It isn’t on any site yet.'
              : 'Once it’s registered, add it to the sites that may use it.'}
          </ui.DialogDescription>
        </ui.DialogHeader>
        {open && <ComputeHubForm hub={hub} onDone={() => onOpenChange(false)} />}
      </ui.DialogContent>
    </ui.Dialog>
  );
}

function SiteRow({ hub, site }: { hub: ComputeHubDTO; site: HubSite }) {
  const remover = useFetcher<HubResponse>();
  useHubFeedback(remover);
  const [confirming, setConfirming] = useState(false);
  const removing = remover.state !== 'idle';
  return (
    <li className={cn('flex gap-3 items-center px-5 py-3', removing && 'opacity-50')}>
      <Server className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex-1 min-w-0">
        <Link
          className="text-sm hover:underline underline-offset-4"
          to={`/app/sites/${site.name}/compute`}
        >
          {site.title}
        </Link>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {site.usedBy.length > 0 ? `Used by ${site.usedBy.join(', ')}` : 'Not in use'}
        </p>
      </div>
      <ui.Menu>
        <ui.MenuTrigger asChild>
          <ui.Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${site.title}`}
            disabled={removing}
          >
            <EllipsisVertical />
          </ui.Button>
        </ui.MenuTrigger>
        <ui.MenuContent align="end" className="w-56">
          <ui.MenuItem
            onSelect={() => setConfirming(true)}
            className="flex items-center group/remove"
          >
            <Trash2 className="mr-3 transition-colors size-4 group-data-[highlighted]/remove:text-destructive" />
            Remove from site
          </ui.MenuItem>
        </ui.MenuContent>
      </ui.Menu>
      <RemoveDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Remove ${hub.title} from ${site.title}?`}
        message={
          site.usedBy.length > 0
            ? `${site.title} uses ${hub.title}. Removing it leaves ${site.usedBy.join(', ')} with no compute hub.`
            : `${site.title}’s admins will no longer be able to choose ${hub.title}.`
        }
        confirmLabel="Remove from site"
        onRemove={() =>
          remover.submit({ intent: 'remove-site', id: hub.id, siteId: site.id }, { method: 'POST' })
        }
      />
    </li>
  );
}

function AddSite({ hub, options }: { hub: ComputeHubDTO; options: SiteOption[] }) {
  const adder = useFetcher<HubResponse>();
  const [siteId, setSiteId] = useState('');
  useHubFeedback(adder, () => setSiteId(''));
  const busy = adder.state !== 'idle';
  if (options.length === 0) {
    return <p className="text-xs text-muted-foreground">It’s on every site.</p>;
  }
  return (
    <div className="flex flex-wrap gap-2 items-center">
      <ui.Select value={siteId} onValueChange={setSiteId} disabled={busy}>
        <ui.SelectTrigger className="w-72 bg-background" aria-label={`Site to add ${hub.title} to`}>
          <ui.SelectValue placeholder="Choose a site" />
        </ui.SelectTrigger>
        <ui.SelectContent>
          {options.map((site) => (
            <ui.SelectItem key={site.id} value={site.id}>
              {site.title}
              {!site.computeEnabled && ' (compute not in its plan)'}
            </ui.SelectItem>
          ))}
        </ui.SelectContent>
      </ui.Select>
      <ui.StatefulButton
        type="button"
        size="sm"
        busy={busy}
        disabled={busy || !siteId}
        onClick={() => adder.submit({ intent: 'add-site', id: hub.id, siteId }, { method: 'POST' })}
      >
        <Plus /> Add to site
      </ui.StatefulButton>
    </div>
  );
}

function HubCard({
  hub,
  sites,
  allSites,
}: {
  hub: ComputeHubDTO;
  sites: HubSite[];
  allSites: SiteOption[];
}) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const remover = useFetcher<HubResponse>();
  useHubFeedback(remover);
  const removing = remover.state !== 'idle';
  const attached = new Set(sites.map((site) => site.id));

  return (
    <ui.Section className={cn(removing && 'opacity-50')}>
      <ui.SectionHead
        title={hub.title}
        action={
          <ui.Menu>
            <ui.MenuTrigger asChild>
              <ui.Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${hub.title}`}
                disabled={removing}
              >
                <EllipsisVertical />
              </ui.Button>
            </ui.MenuTrigger>
            <ui.MenuContent align="end" className="w-60">
              <ui.MenuItem onSelect={() => setEditing(true)} className="flex items-center">
                <Pencil className="mr-3 size-4" /> Edit hub
              </ui.MenuItem>
              <ui.MenuItem
                disabled={sites.length > 0}
                onSelect={() => setConfirming(true)}
                className="flex items-center group/remove"
              >
                <Trash2 className="mr-3 transition-colors size-4 group-data-[highlighted]/remove:text-destructive" />
                {sites.length > 0 ? 'Remove from every site first' : 'Remove from registry'}
              </ui.MenuItem>
            </ui.MenuContent>
          </ui.Menu>
        }
      >
        <span className="flex flex-wrap gap-2 items-center">
          <ui.Tag tone="outline">{COMPUTE_HUB_KIND_LABEL[hub.kind]}</ui.Tag>
          <span className="font-mono text-xs break-all">{hub.url}</span>
        </span>
      </ui.SectionHead>

      <div className="px-5 py-4 space-y-3">
        {hub.description && <p className="text-sm">{hub.description}</p>}
        <ComputeHubHealth hubId={hub.id} kind={hub.kind} url={hub.url} auto label="Check again" />
      </div>

      <div className="px-5 pt-3 pb-2 border-t border-stone-200 dark:border-stone-600">
        <h3 className="text-xs font-medium tracking-wide uppercase text-muted-foreground">Sites</h3>
      </div>
      {sites.length === 0 ? (
        <p className="px-5 pb-3 text-sm text-muted-foreground">
          Not on any site yet. Add it to a site, and that site’s admins can choose it.
        </p>
      ) : (
        <ul className="divide-y divide-stone-200 dark:divide-stone-600">
          {sites.map((site) => (
            <SiteRow key={site.id} hub={hub} site={site} />
          ))}
        </ul>
      )}
      <div className="px-5 py-3 border-t border-stone-200 dark:border-stone-600 bg-muted/40">
        <AddSite hub={hub} options={allSites.filter((site) => !attached.has(site.id))} />
      </div>

      <HubDialog hub={hub} sites={sites.length} open={editing} onOpenChange={setEditing} />
      <RemoveDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Remove ${hub.title} from the registry?`}
        message="It can’t be added to sites again unless a system admin registers it again."
        confirmLabel="Remove hub"
        onRemove={() => remover.submit({ intent: 'delete', id: hub.id }, { method: 'POST' })}
      />
    </ui.Section>
  );
}

function Empty({ onRegister }: { onRegister: () => void }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center border border-dashed border-border">
      <div className="flex justify-center items-center mb-4 border size-11 border-border bg-muted/40">
        <Cpu className="size-5 text-muted-foreground" />
      </div>
      <h2 className="text-base font-semibold">No hubs registered</h2>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        Register a BinderHub or JupyterHub, then add it to the sites that may use it.
      </p>
      <ui.Button className="mt-5" onClick={onRegister}>
        <Plus /> Register hub
      </ui.Button>
    </div>
  );
}

export default function ComputeHubs({ loaderData }: Route.ComponentProps) {
  const { hubs, sites: allSites } = loaderData;
  const [registering, setRegistering] = useState(false);
  return (
    <PageFrame
      title="Compute Hubs"
      header={
        <FrameHeader
          title="Compute Hubs"
          description={
            <span className="block text-sm max-w-[40rem]">
              The BinderHubs and JupyterHubs readers can run submissions’ code on. A site can only
              use a hub added to it here.
            </span>
          }
          actionAlign="right"
          action={
            hubs.length > 0 && (
              <ui.Button onClick={() => setRegistering(true)}>
                <Plus /> Register hub
              </ui.Button>
            )
          }
        />
      }
      containerClassName="space-y-8"
    >
      {hubs.length === 0 ? (
        <Empty onRegister={() => setRegistering(true)} />
      ) : (
        hubs.map(({ hub, sites }) => (
          <HubCard key={hub.id} hub={hub} sites={sites} allSites={allSites} />
        ))
      )}
      <HubDialog open={registering} onOpenChange={setRegistering} />
    </PageFrame>
  );
}
