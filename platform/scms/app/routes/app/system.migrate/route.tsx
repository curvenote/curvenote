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
  cn,
} from '@curvenote/scms-core';
import { dbGetWorkDistribution } from './db.server';
import {
  GROUP_BY_OPTIONS,
  parseWorkDistributionParams,
  type Distribution,
  type DistributionRow,
  type WorkDistributionParams,
} from './workDistribution';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@curvenote/design/table';
import { Input } from '@curvenote/design/input';
import { Label } from '@curvenote/design/label';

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
      <TableCell className="text-right tabular-nums">{number.format(row.works)}</TableCell>
      <TableCell className="text-right tabular-nums">{number.format(row.versions)}</TableCell>
      <TableCell className="text-right tabular-nums">{number.format(row.submissions)}</TableCell>
      <TableCell className="text-right tabular-nums">{number.format(row.worksSubmitted)}</TableCell>
      {statuses.map((status) => (
        <TableCell key={status} className="text-right tabular-nums">
          {number.format(row.byStatus[status] ?? 0)}
        </TableCell>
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
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{groupLabel}</TableHead>
            <TableHead className="text-right">Works created</TableHead>
            <TableHead className="text-right">Versions</TableHead>
            <TableHead className="text-right">Submissions</TableHead>
            <TableHead className="text-right">Works submitted</TableHead>
            {statuses.map((status) => (
              <TableHead key={status} className="text-right">
                {status}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.key ?? 'none'}>
              <TableCell>
                <div>{row.label}</div>
                {row.secondary && (
                  <div className="text-xs text-muted-foreground">{row.secondary}</div>
                )}
              </TableCell>
              <Cells row={row} statuses={statuses} />
            </TableRow>
          ))}
          <TableRow className="font-medium">
            <TableCell>{totals.label}</TableCell>
            <Cells row={totals} statuses={statuses} />
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}

function WorkDistributionControls({ params }: { params: WorkDistributionParams }) {
  return (
    <Form method="get" className="flex flex-wrap items-end gap-4 mb-6">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="groupBy">Group by</Label>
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
        <Label htmlFor="from">From</Label>
        <Input id="from" type="date" name="from" defaultValue={params.from ?? ''} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="to">To</Label>
        <Input id="to" type="date" name="to" defaultValue={params.to ?? ''} />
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
        <div className={cn(loading && 'opacity-60')}>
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
