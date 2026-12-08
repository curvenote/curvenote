import type { Route } from './+types/route';
import { Form, useNavigation } from 'react-router';
import { withAppSystemContext } from '@curvenote/scms-server';
import {
  PageFrame,
  SectionWithHeading,
  SystemAdminBadge,
  getBrandingFromMetaMatches,
  joinPageTitle,
  system,
  ui,
} from '@curvenote/scms-core';
import { dbGetWorkDistribution } from './db.server';
import {
  GROUP_BY_OPTIONS,
  parseWorkDistributionParams,
  type Distribution,
  type DistributionRow,
  type WorkDistributionParams,
} from './workDistribution';

export const meta: Route.MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('Migrate', 'System Administration', branding.title) }];
};

export async function loader(args: Route.LoaderArgs) {
  await withAppSystemContext(args, [system.migrate.run], { redirectTo: '/app' });
  // a bad param falls back to its default (see parseWorkDistributionParams), so this never 400s
  const params = parseWorkDistributionParams(new URL(args.request.url).searchParams);
  const distribution = await dbGetWorkDistribution(params);
  return { params, distribution };
}

const number = new Intl.NumberFormat('en-US');

function Cells({ row, statuses }: { row: DistributionRow; statuses: string[] }) {
  return (
    <>
      <td className="px-3 py-2 text-right tabular-nums">{number.format(row.works)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{number.format(row.versions)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{number.format(row.submissions)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{number.format(row.worksSubmitted)}</td>
      {statuses.map((status) => (
        <td key={status} className="px-3 py-2 text-right tabular-nums">
          {number.format(row.byStatus[status] ?? 0)}
        </td>
      ))}
    </>
  );
}

function DistributionTable({
  distribution,
  groupLabel,
}: {
  distribution: Distribution;
  groupLabel: string;
}) {
  const { rows, totals, statuses } = distribution;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left">
            <th className="px-3 py-2 font-medium">{groupLabel}</th>
            <th className="px-3 py-2 font-medium text-right">Works created</th>
            <th className="px-3 py-2 font-medium text-right">Versions</th>
            <th className="px-3 py-2 font-medium text-right">Submissions</th>
            <th className="px-3 py-2 font-medium text-right">Works submitted</th>
            {statuses.map((status) => (
              <th key={status} className="px-3 py-2 font-medium text-right">
                {status}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key ?? 'none'} className="border-b">
              <td className="px-3 py-2">
                <div>{row.label}</div>
                {row.secondary && (
                  <div className="text-xs text-muted-foreground">{row.secondary}</div>
                )}
              </td>
              <Cells row={row} statuses={statuses} />
            </tr>
          ))}
          <tr className="font-medium">
            <td className="px-3 py-2">{totals.label}</td>
            <Cells row={totals} statuses={statuses} />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function WorkDistributionControls({ params }: { params: WorkDistributionParams }) {
  return (
    <Form method="get" className="flex flex-wrap items-end gap-4 mb-6">
      <div className="flex flex-col gap-1.5">
        <ui.Label htmlFor="groupBy">Group by</ui.Label>
        <ui.Select name="groupBy" defaultValue={params.groupBy}>
          <ui.SelectTrigger id="groupBy" className="w-40">
            <ui.SelectValue />
          </ui.SelectTrigger>
          <ui.SelectContent>
            {GROUP_BY_OPTIONS.map((option) => (
              <ui.SelectItem key={option.value} value={option.value}>
                {option.label}
              </ui.SelectItem>
            ))}
          </ui.SelectContent>
        </ui.Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <ui.Label htmlFor="from">From</ui.Label>
        <ui.Input id="from" type="date" name="from" defaultValue={params.from ?? ''} />
      </div>
      <div className="flex flex-col gap-1.5">
        <ui.Label htmlFor="to">To</ui.Label>
        <ui.Input id="to" type="date" name="to" defaultValue={params.to ?? ''} />
      </div>
      <ui.Button type="submit">Apply</ui.Button>
    </Form>
  );
}

export default function Migrate({ loaderData }: Route.ComponentProps) {
  const { params, distribution } = loaderData;
  const navigation = useNavigation();
  const loading = navigation.state === 'loading';
  const groupLabel = GROUP_BY_OPTIONS.find((o) => o.value === params.groupBy)?.label ?? 'Group';
  return (
    <PageFrame
      title="Migrate"
      description="Platform statistics: how works and submissions spread across users, sites and time."
    >
      <div className="flex gap-2 items-center mb-6">
        <SystemAdminBadge />
      </div>
      <SectionWithHeading heading="Work distribution">
        <p className="mb-4 text-sm text-muted-foreground">
          Works, versions and submissions created in a date range. Leave a date empty for no limit.
        </p>
        <WorkDistributionControls
          // remount so the inputs show the params the loader settled on
          key={`${params.groupBy}|${params.from}|${params.to}`}
          params={params}
        />
        <div className={loading ? 'opacity-60' : undefined}>
          <DistributionTable distribution={distribution} groupLabel={groupLabel} />
          <p className="mt-3 text-xs text-muted-foreground">
            {params.groupBy === 'site'
              ? 'A work submitted to two sites counts in both rows; the total counts it once. Only works submitted to a site are counted. '
              : ''}
            Dates are in UTC. A submission&apos;s status is that of its newest version.
          </p>
        </div>
      </SectionWithHeading>
    </PageFrame>
  );
}
