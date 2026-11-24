import {
  COMPUTE_HUB_KIND_LABEL,
  ComputeHubHealth,
  ui,
  type ComputeHubDTO,
} from '@curvenote/scms-core';
import { CurvenoteSupportLink } from '../../components/ContactCurvenote.js';
import type { UnregisteredServer } from './HubSelect.js';

/** A hub on the site, with what uses it: `The site` or kinds' titles. */
export type SiteHub = { hub: ComputeHubDTO; usedBy: string[] };
export type UnregisteredUse = { server: UnregisteredServer; usedBy: string };

const th =
  'px-5 py-2.5 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase';
const td = 'px-5 py-3 align-top';

function UsedBy({ usedBy }: { usedBy: string[] }) {
  return (
    <span>
      {usedBy.length > 0 ? (
        usedBy.join(', ')
      ) : (
        <span className="text-muted-foreground">Not in use</span>
      )}
    </span>
  );
}

/**
 * The hubs a system admin has added to the site, each with its details and health. Site admins
 * choose among them below; they can't add one.
 */
export function HubsTable({
  site,
  hubs,
  unregistered,
}: {
  site: { title: string };
  hubs: SiteHub[];
  unregistered: UnregisteredUse[];
}) {
  return (
    <ui.Section>
      <ui.SectionHead title="Compute hubs">
        The hubs readers can run {site.title}’s code on. Curvenote adds hubs to the site.
      </ui.SectionHead>
      <table className="w-full text-sm">
        <thead className="border-b border-border bg-muted/40">
          <tr>
            <th className={th}>Hub</th>
            <th className={`${th} w-32`}>Used by</th>
            <th className={`${th} w-72`}>Health</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-200 dark:divide-stone-600">
          {hubs.length === 0 && unregistered.length === 0 && (
            <tr>
              <td colSpan={3} className={`${td} text-muted-foreground`}>
                No compute hub is on this site, so its readers can’t run code. Contact{' '}
                <CurvenoteSupportLink
                  title={`Add a compute hub to ${site.title}`}
                  prompt="Which hub should the site use, if you know?"
                />{' '}
                to add one.
              </td>
            </tr>
          )}
          {hubs.map(({ hub, usedBy }) => (
            <tr key={hub.id}>
              <td className={td}>
                <div className="space-y-1">
                  <div className="flex gap-2 items-center">
                    <span className="font-medium">{hub.title}</span>
                    <ui.Tag tone="outline">{COMPUTE_HUB_KIND_LABEL[hub.kind]}</ui.Tag>
                  </div>
                  {hub.description && (
                    <p className="text-sm text-muted-foreground">{hub.description}</p>
                  )}
                  <p className="font-mono text-xs break-all text-muted-foreground">{hub.url}</p>
                </div>
              </td>
              <td className={td}>
                <UsedBy usedBy={usedBy} />
              </td>
              <td className={td}>
                <ComputeHubHealth
                  hubId={hub.id}
                  kind={hub.kind}
                  url={hub.url}
                  auto
                  compact
                  label="Check again"
                />
              </td>
            </tr>
          ))}
          {unregistered.map(({ server, usedBy }) => (
            <tr key={`${usedBy} ${server.url}`}>
              <td className={td}>
                <div className="space-y-1">
                  <div className="flex gap-2 items-center">
                    <span className="font-medium">Legacy hub assignment</span>
                    <ui.Tag tone="outline">{COMPUTE_HUB_KIND_LABEL[server.kind]}</ui.Tag>
                  </div>
                  <p className="font-mono text-xs break-all text-muted-foreground">{server.url}</p>
                </div>
              </td>
              <td className={td}>
                <UsedBy usedBy={[usedBy]} />
              </td>
              <td className={`${td} text-muted-foreground`}>
                Can’t be checked until a system admin registers it.
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ui.Section>
  );
}
