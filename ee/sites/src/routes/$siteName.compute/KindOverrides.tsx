import { useEffect, useMemo, useState } from 'react';
import { EllipsisVertical, Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { useFetcher } from 'react-router';
import { DEFAULT_BINDER_URL, cn, ui, type ComputeHubDTO } from '@curvenote/scms-core';
import type { ComputeSettings } from './compute.js';
import { isComputeOn } from './compute.js';
import type { Choice, KindForm } from './formState.js';
import {
  FLAG_KEYS,
  FLAGS,
  HUB_INHERIT,
  HUB_KEEP,
  kindFormFrom,
  kindOverridesFrom,
} from './formState.js';
import { HubSelect, type UnregisteredServer } from './HubSelect.js';
import { useSaveFeedback, type SaveResponse } from './SiteComputeForm.js';

function onOff(value: boolean | undefined) {
  return value ? 'on' : 'off';
}

function ChoiceSelect({
  id,
  label,
  hint,
  value,
  inherited,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: Choice;
  inherited: string;
  disabled: boolean;
  onChange: (value: Choice) => void;
}) {
  return (
    <div className="grid gap-x-4 gap-y-1 items-center sm:grid-cols-[1fr_14rem]">
      <div>
        <ui.Label htmlFor={id}>{label}</ui.Label>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <ui.Select value={value} onValueChange={(v) => onChange(v as Choice)} disabled={disabled}>
        <ui.SelectTrigger id={id} className="w-full">
          <ui.SelectValue />
        </ui.SelectTrigger>
        <ui.SelectContent>
          <ui.SelectItem value="inherit">Same as the site ({inherited})</ui.SelectItem>
          <ui.SelectItem value="on">On</ui.SelectItem>
          <ui.SelectItem value="off">Off</ui.SelectItem>
        </ui.SelectContent>
      </ui.Select>
    </div>
  );
}

/** Where code runs for these settings, as the theme picks it: a dedicated hub wins over Binder. */
export function serverSummary(settings: ComputeSettings) {
  if (settings.dedicatedHub?.url) return settings.dedicatedHub.title || settings.dedicatedHub.url;
  return settings.binderUrlOverride ?? `the project’s Binder (${DEFAULT_BINDER_URL} by default)`;
}

export type KindCompute = {
  name: string;
  title: string | null;
  overrides: ComputeSettings;
  /** The kind's hub: a hub id, `inherit` or `keep` */
  hub: string;
  unregistered?: UnregisteredServer;
};

function kindTitle(kind: { name: string; title?: string | null }) {
  return kind.title || kind.name;
}

/** Whether the kind changes anything the site sets, its hub included. */
export function hasOverrides(kind: KindCompute) {
  const form = kindFormFrom(kind.overrides, kind.hub);
  return Object.keys(kindOverridesFrom(form)).length > 0 || form.hub !== HUB_INHERIT;
}

/** What a kind changes from the site, in words: `Compute off`, `Run figures: on`, a hub. */
export function overrideSummary(
  form: KindForm,
  hubs: ComputeHubDTO[],
  unregistered?: UnregisteredServer,
): string[] {
  const changes: string[] = [];
  if (form.enable !== 'inherit') changes.push(`Compute ${form.enable}`);
  for (const key of FLAG_KEYS) {
    if (form.flags[key] !== 'inherit') changes.push(`${FLAGS[key].label}: ${form.flags[key]}`);
  }
  if (form.hub === HUB_KEEP && unregistered) changes.push(`Runs on ${unregistered.url}`);
  else if (form.hub !== HUB_INHERIT) {
    const hub = hubs.find((h) => h.id === form.hub);
    if (hub) changes.push(`Runs on ${hub.title}`);
  }
  return changes;
}

/** One kind's overrides of the site's compute settings: the body of the dialog that edits them. */
function KindOverrideForm({
  kind,
  site,
  siteServer,
  hubs,
  onDone,
}: {
  kind: KindCompute;
  /** What every article gets from the site, its hub included */
  site: ComputeSettings;
  /** Where the site's articles run their code, in words: its hub's name */
  siteServer: string;
  hubs: ComputeHubDTO[];
  onDone: () => void;
}) {
  const fetcher = useFetcher<SaveResponse>();
  useSaveFeedback(fetcher);
  const saved = useMemo(() => kindFormFrom(kind.overrides, kind.hub), [kind.overrides, kind.hub]);
  const [form, setForm] = useState(saved);
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data?.info) onDone();
  }, [fetcher.state, fetcher.data]);

  const busy = fetcher.state !== 'idle';
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const pending = kindOverridesFrom(form);
  const chosen = hubs.find((h) => h.id === form.hub);
  const server = chosen
    ? chosen.title
    : form.hub === HUB_KEEP && kind.unregistered
      ? kind.unregistered.url
      : siteServer;
  const effective = { ...site, ...pending };
  const id = `kind-${kind.name}`;

  const save = () =>
    fetcher.submit(
      {
        intent: 'save-kind',
        kindName: kind.name,
        overrides: JSON.stringify(pending),
        hub: form.hub,
      },
      { method: 'POST', preventScrollReset: true },
    );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        With these settings: {isComputeOn(effective) ? `compute on, with ${server}` : 'compute off'}
        .
      </p>
      <div className="space-y-3">
        <ChoiceSelect
          id={`${id}-enable`}
          label="Compute"
          value={form.enable}
          inherited={isComputeOn(site) ? 'on' : 'off'}
          disabled={busy}
          onChange={(enable) => setForm({ ...form, enable })}
        />
        {FLAG_KEYS.map((key) => (
          <ChoiceSelect
            key={key}
            id={`${id}-${key}`}
            label={FLAGS[key].label}
            hint={FLAGS[key].hint}
            value={form.flags[key]}
            inherited={onOff(site[key])}
            disabled={busy}
            onChange={(value) => setForm({ ...form, flags: { ...form.flags, [key]: value } })}
          />
        ))}
      </div>

      <HubSelect
        id={`${id}-hub`}
        value={form.hub}
        hubs={hubs}
        base={{ value: HUB_INHERIT, label: `Same as the site (${siteServer})` }}
        unregistered={kind.unregistered}
        binderUnavailable={
          site.dedicatedHub
            ? 'The site uses a dedicated JupyterHub, which a theme uses instead of Binder, so a kind can’t switch to a BinderHub.'
            : undefined
        }
        disabled={busy}
        onChange={(value) => setForm({ ...form, hub: value })}
      />

      <ui.DialogFooter>
        <ui.Button type="button" variant="outline" disabled={busy} onClick={onDone}>
          Cancel
        </ui.Button>
        <ui.StatefulButton
          type="button"
          busy={busy}
          overlayBusy
          disabled={!dirty || busy}
          onClick={save}
        >
          Save changes
        </ui.StatefulButton>
      </ui.DialogFooter>
    </div>
  );
}

function OverrideDialog({
  kind,
  site,
  siteServer,
  hubs,
  open,
  onOpenChange,
}: {
  kind?: KindCompute;
  site: ComputeSettings;
  siteServer: string;
  hubs: ComputeHubDTO[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <ui.Dialog open={open} onOpenChange={onOpenChange}>
      <ui.DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <ui.DialogHeader>
          <ui.DialogTitle>{kind ? `${kindTitle(kind)} override` : 'Override'}</ui.DialogTitle>
          <ui.DialogDescription>
            What {kind ? kindTitle(kind) : 'this kind’s'} submissions get instead of the site’s
            settings. Anything left the same as the site follows the site when it changes.
          </ui.DialogDescription>
        </ui.DialogHeader>
        {open && kind && (
          <KindOverrideForm
            kind={kind}
            site={site}
            siteServer={siteServer}
            hubs={hubs}
            onDone={() => onOpenChange(false)}
          />
        )}
      </ui.DialogContent>
    </ui.Dialog>
  );
}

function OverrideRow({
  kind,
  hubs,
  canUpdate,
  onEdit,
}: {
  kind: KindCompute;
  hubs: ComputeHubDTO[];
  canUpdate: boolean;
  onEdit: () => void;
}) {
  const remover = useFetcher<SaveResponse>();
  useSaveFeedback(remover);
  const [confirming, setConfirming] = useState(false);
  const removing = remover.state !== 'idle';
  const title = kindTitle(kind);
  const changes = overrideSummary(kindFormFrom(kind.overrides, kind.hub), hubs, kind.unregistered);

  return (
    <li className={cn('flex gap-3 items-center px-5 py-3', removing && 'opacity-50')}>
      <Layers className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex-1 min-w-0">
        <p className="text-sm">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{changes.join(' · ')}</p>
      </div>
      {canUpdate && (
        <ui.Menu>
          <ui.MenuTrigger asChild>
            <ui.Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for the ${title} override`}
              disabled={removing}
            >
              <EllipsisVertical />
            </ui.Button>
          </ui.MenuTrigger>
          <ui.MenuContent align="end" className="w-56">
            <ui.MenuItem onSelect={onEdit} className="flex items-center">
              <Pencil className="mr-3 size-4" /> Edit override
            </ui.MenuItem>
            <ui.MenuItem
              onSelect={() => setConfirming(true)}
              className="flex items-center group/remove"
            >
              <Trash2 className="mr-3 transition-colors size-4 group-data-[highlighted]/remove:text-destructive" />
              Remove override
            </ui.MenuItem>
          </ui.MenuContent>
        </ui.Menu>
      )}
      <ui.Dialog open={confirming} onOpenChange={setConfirming}>
        <ui.DialogContent className="max-w-md">
          <ui.DialogHeader>
            <ui.DialogTitle>Remove the {title} override?</ui.DialogTitle>
            <ui.DialogDescription>
              {title} submissions will get the site’s settings, and its hub.
            </ui.DialogDescription>
          </ui.DialogHeader>
          <ui.DialogFooter>
            <ui.Button variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </ui.Button>
            <ui.Button
              variant="destructive"
              onClick={() => {
                setConfirming(false);
                remover.submit(
                  { intent: 'save-kind', kindName: kind.name, overrides: '{}', hub: HUB_INHERIT },
                  { method: 'POST', preventScrollReset: true },
                );
              }}
            >
              Remove override
            </ui.Button>
          </ui.DialogFooter>
        </ui.DialogContent>
      </ui.Dialog>
    </li>
  );
}

/**
 * The submission kinds that change the site's compute settings for their own articles. Only kinds
 * with an override are listed; another kind gets one from Add override.
 */
export function KindOverrides({
  kinds,
  site,
  siteHub,
  hubs,
  canUpdate,
}: {
  kinds: KindCompute[];
  site: ComputeSettings;
  /** The site's hub: a hub id, `none` or `keep` */
  siteHub: string;
  hubs: ComputeHubDTO[];
  canUpdate: boolean;
}) {
  // A registered hub by its name, as the site's admins chose it; anything else by its address
  const siteServer = hubs.find((h) => h.id === siteHub)?.title ?? serverSummary(site);
  const [editing, setEditing] = useState<string | null>(null);
  const overridden = kinds.filter(hasOverrides);
  const others = kinds.filter((kind) => !hasOverrides(kind));
  const kind = kinds.find((k) => k.name === editing);

  return (
    <ui.Section>
      <ui.SectionHead
        title="Submission Kind overrides"
        action={
          canUpdate &&
          others.length > 0 && (
            <ui.Menu>
              <ui.MenuTrigger asChild>
                <ui.Button variant="outline" size="sm">
                  <Plus /> Add override
                </ui.Button>
              </ui.MenuTrigger>
              <ui.MenuContent align="end" className="w-56">
                {others.map((other) => (
                  <ui.MenuItem key={other.name} onSelect={() => setEditing(other.name)}>
                    {kindTitle(other)}
                  </ui.MenuItem>
                ))}
              </ui.MenuContent>
            </ui.Menu>
          )
        }
      >
        Settings can be changed on each Kind.
      </ui.SectionHead>
      {overridden.length > 0 ? (
        <ul className="divide-y divide-stone-200 dark:divide-stone-600">
          {overridden.map((k) => (
            <OverrideRow
              key={k.name}
              kind={k}
              hubs={hubs}
              canUpdate={canUpdate}
              onEdit={() => setEditing(k.name)}
            />
          ))}
        </ul>
      ) : (
        <p className="px-5 py-3 text-sm text-muted-foreground">
          {kinds.length === 0
            ? 'This site has no submission kinds yet.'
            : 'No kind changes the site’s settings, so every submission gets them.'}
        </p>
      )}
      <OverrideDialog
        kind={kind}
        site={site}
        siteServer={siteServer}
        hubs={hubs}
        open={!!kind}
        onOpenChange={(open) => !open && setEditing(null)}
      />
    </ui.Section>
  );
}
