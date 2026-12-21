import { useEffect, useMemo, useState } from 'react';
import { useFetcher } from 'react-router';
import type { FetcherWithComponents } from 'react-router';
import { ui, type ComputeHubDTO } from '@curvenote/scms-core';
import type { ComputeSettings } from './compute.js';
import { FLAG_KEYS, FLAGS, HUB_NONE, siteFormFrom, siteSettingsFrom } from './formState.js';
import { HubSelect, type UnregisteredServer } from './HubSelect.js';
import { Checkbox } from '@curvenote/design/checkbox';
import { Label } from '@curvenote/design/label';
import { Spinner } from '@curvenote/design/spinner';
import { Switch } from '@curvenote/design/switch';

export type SaveResponse = { info?: string; error?: string | { message?: string } };

/** Toast a save's outcome once it settles. */
export function useSaveFeedback(fetcher: FetcherWithComponents<SaveResponse>) {
  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    const { error, info } = fetcher.data;
    if (error) ui.toastError(typeof error === 'string' ? error : (error.message ?? 'Not saved'));
    else if (info) ui.toastSuccess(info);
  }, [fetcher.state, fetcher.data]);
}

export function SiteComputeForm({
  settings,
  hub,
  hubs,
  unregistered,
  canUpdate,
}: {
  settings: ComputeSettings;
  /** The site's hub: a hub id, `none` or `keep` */
  hub: string;
  hubs: ComputeHubDTO[];
  unregistered?: UnregisteredServer;
  canUpdate: boolean;
}) {
  const fetcher = useFetcher<SaveResponse>();
  useSaveFeedback(fetcher);
  const saved = useMemo(() => siteFormFrom(settings, hub), [settings, hub]);
  const [form, setForm] = useState(saved);
  // A save reloads the settings: start again from what was stored
  useEffect(() => setForm(saved), [saved]);

  const busy = fetcher.state !== 'idle';
  const disabled = busy || !canUpdate;
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);

  const save = () =>
    fetcher.submit(
      {
        intent: 'save-site',
        settings: JSON.stringify(siteSettingsFrom(form, settings)),
        hub: form.hub,
      },
      { method: 'POST', preventScrollReset: true },
    );

  return (
    <ui.Section>
      <ui.SectionHead
        title="Site"
        action={
          <div className="flex gap-2 items-center">
            <Label htmlFor="site-compute-on" className="text-sm">
              Compute on
            </Label>
            <Switch
              id="site-compute-on"
              checked={form.on}
              onCheckedChange={(on) => setForm({ ...form, on })}
              disabled={disabled}
            />
          </div>
        }
      >
        These settings apply to all submissions on the site, but can be overridden for a given
        submission kind. Note: authors still have to opt in with a{' '}
        <code className="font-mono">jupyter: true</code> flag to enable compute on their submission.
      </ui.SectionHead>

      <div className="px-5 py-4 space-y-5">
        <HubSelect
          id="site-hub"
          value={form.hub}
          hubs={hubs}
          base={{
            value: HUB_NONE,
            label: 'None: each submission’s own Binder settings',
          }}
          unregistered={unregistered}
          disabled={disabled}
          onChange={(value) => setForm({ ...form, hub: value })}
        />

        <fieldset className="space-y-3">
          <legend className="mb-3 text-xs font-medium tracking-wide uppercase text-muted-foreground">
            Features
          </legend>
          {FLAG_KEYS.map((key) => (
            <div key={key} className="flex items-start space-x-2">
              <Checkbox
                id={`site-${key}`}
                className="mt-0.5"
                checked={form.flags[key]}
                onCheckedChange={(checked) =>
                  setForm({ ...form, flags: { ...form.flags, [key]: checked === true } })
                }
                disabled={disabled}
              />
              <div>
                <Label htmlFor={`site-${key}`}>{FLAGS[key].label}</Label>
                <p className="text-xs text-muted-foreground">{FLAGS[key].hint}</p>
              </div>
            </div>
          ))}
        </fieldset>
      </div>

      {canUpdate && (
        <div className="flex gap-2 justify-end items-center px-5 py-3 border-t bg-muted/40">
          {dirty && <span className="mr-auto text-xs text-muted-foreground">Unsaved changes</span>}
          <ui.Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!dirty || busy}
            onClick={() => setForm(saved)}
          >
            Discard
          </ui.Button>
          <ui.Button type="button" size="sm" disabled={busy || !dirty} onClick={save}>
            {busy && <Spinner data-icon="inline-start" />}
            Save changes
          </ui.Button>
        </div>
      )}
    </ui.Section>
  );
}
