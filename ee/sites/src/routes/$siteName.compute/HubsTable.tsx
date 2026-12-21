import {
  COMPUTE_HUB_KIND_LABEL,
  ComputeHubHealth,
  ui,
  type ComputeHubDTO,
} from '@curvenote/scms-core';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@curvenote/design/table';
import { CurvenoteSupportLink } from '../../components/ContactCurvenote.js';
import type { UnregisteredServer } from './HubSelect.js';

/** A hub on the site, with what uses it: `The site` or kinds' titles. */
export type SiteHub = { hub: ComputeHubDTO; usedBy: string[] };
export type UnregisteredUse = { server: UnregisteredServer; usedBy: string };

const th = 'px-5 text-xs font-medium tracking-wide text-muted-foreground uppercase';
const td = 'px-5 py-3 align-top whitespace-normal';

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
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow className="hover:bg-transparent">
            <TableHead className={th}>Hub</TableHead>
            <TableHead className={`${th} w-32`}>Used by</TableHead>
            <TableHead className={`${th} w-72`}>Health</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {hubs.length === 0 && unregistered.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={3} className={`${td} text-muted-foreground`}>
                No compute hub is on this site, so its readers can’t run code. Contact{' '}
                <CurvenoteSupportLink
                  title={`Add a compute hub to ${site.title}`}
                  prompt="Which hub should the site use, if you know?"
                />{' '}
                to add one.
              </TableCell>
            </TableRow>
          )}
          {hubs.map(({ hub, usedBy }) => (
            <TableRow key={hub.id}>
              <TableCell className={td}>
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
              </TableCell>
              <TableCell className={td}>
                <UsedBy usedBy={usedBy} />
              </TableCell>
              <TableCell className={td}>
                <ComputeHubHealth
                  hubId={hub.id}
                  kind={hub.kind}
                  url={hub.url}
                  auto
                  compact
                  label="Check again"
                />
              </TableCell>
            </TableRow>
          ))}
          {unregistered.map(({ server, usedBy }) => (
            <TableRow key={`${usedBy} ${server.url}`}>
              <TableCell className={td}>
                <div className="space-y-1">
                  <div className="flex gap-2 items-center">
                    <span className="font-medium">Legacy hub assignment</span>
                    <ui.Tag tone="outline">{COMPUTE_HUB_KIND_LABEL[server.kind]}</ui.Tag>
                  </div>
                  <p className="font-mono text-xs break-all text-muted-foreground">{server.url}</p>
                </div>
              </TableCell>
              <TableCell className={td}>
                <UsedBy usedBy={[usedBy]} />
              </TableCell>
              <TableCell className={`${td} text-muted-foreground`}>
                Can’t be checked until a system admin registers it.
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ui.Section>
  );
}
