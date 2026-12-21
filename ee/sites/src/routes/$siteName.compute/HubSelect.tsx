import { COMPUTE_HUB_KIND_LABEL, ui, type ComputeHubDTO } from '@curvenote/scms-core';
import { CurvenoteSupportLink } from '../../components/ContactCurvenote.js';
import { HUB_KEEP } from './formState.js';
import { Label } from '@curvenote/design/label';

/** A server that is in the theme config but was never registered. */
export type UnregisteredServer = { kind: 'BINDERHUB' | 'JUPYTERHUB'; url: string };

/**
 * Chooses which of the site's hubs a site or kind uses. Site admins can't enter a server: a system
 * admin adds hubs to the site in System > Compute Hubs.
 */
export function HubSelect({
  id,
  value,
  hubs,
  base,
  unregistered,
  binderUnavailable,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  hubs: ComputeHubDTO[];
  /** The choice that isn't a hub: no hub for the site, the site's hub for a kind */
  base: { value: string; label: string };
  /** The server this site or kind has now, if it isn't registered */
  unregistered?: UnregisteredServer;
  /** Why Binder hubs can't be chosen here, if they can't */
  binderUnavailable?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="grid gap-x-4 gap-y-1 items-center sm:grid-cols-[1fr_24rem]">
        <Label htmlFor={id}>Compute hub</Label>
        <ui.Select value={value} onValueChange={onChange} disabled={disabled}>
          <ui.SelectTrigger id={id} className="w-full">
            <ui.SelectValue />
          </ui.SelectTrigger>
          <ui.SelectContent>
            <ui.SelectItem value={base.value}>{base.label}</ui.SelectItem>
            {unregistered && (
              <ui.SelectItem value={HUB_KEEP}>
                Keep {unregistered.url} (legacy hub assignment)
              </ui.SelectItem>
            )}
            {hubs.map((hub) => (
              <ui.SelectItem
                key={hub.id}
                value={hub.id}
                disabled={!!binderUnavailable && hub.kind === 'BINDERHUB'}
              >
                {hub.title} ({COMPUTE_HUB_KIND_LABEL[hub.kind]})
              </ui.SelectItem>
            ))}
          </ui.SelectContent>
        </ui.Select>
      </div>
      {hubs.length === 0 && (
        <p className="text-xs text-muted-foreground">
          No compute hub is enabled for this site yet. If this is unexpected, please contact{' '}
          <CurvenoteSupportLink
            title="No compute hub on this site"
            prompt="Tell us which site this is, and which hub its submissions should run on, if you know."
          >
            support
          </CurvenoteSupportLink>
          .
        </p>
      )}
      {binderUnavailable && hubs.some((hub) => hub.kind === 'BINDERHUB') && (
        <p className="text-xs text-muted-foreground">{binderUnavailable}</p>
      )}
    </div>
  );
}
