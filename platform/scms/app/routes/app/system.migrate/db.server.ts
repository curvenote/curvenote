import { Prisma } from '@curvenote/scms-db';
import { getPrismaClient } from '@curvenote/scms-server';
import {
  buildDistribution,
  dateRangeBounds,
  type Distribution,
  type GroupBy,
  type KeyCount,
  type NameInfo,
  type RawDistribution,
  type StatusCount,
  type SubmissionCount,
  type WorkDistributionParams,
} from './workDistribution';

/**
 * The Work distribution report. Every count is computed in Postgres; dates are stored as ISO
 * strings, so each is cast to a timestamp. Only constants are spliced in (`Prisma.raw` on fixed
 * fragments chosen by `groupBy`); the range bounds are bound parameters.
 */

type Db = NonNullable<Awaited<ReturnType<typeof getPrismaClient>>>;

const TS = (column: string) => Prisma.raw(`${column}::timestamptz`);

/** The bucket key for a month or week, in UTC: `2026-11`, or the Monday `2026-11-30`. */
function bucket(column: string, unit: 'month' | 'week') {
  const format = unit === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD';
  return Prisma.raw(
    `to_char(date_trunc('${unit}', ${column}::timestamptz AT TIME ZONE 'UTC'), '${format}')`,
  );
}

function inRange(column: string, range: ReturnType<typeof dateRangeBounds>) {
  return Prisma.sql`${range.from ? Prisma.sql`AND ${TS(column)} >= ${range.from}` : Prisma.empty}
    ${range.toExclusive ? Prisma.sql`AND ${TS(column)} < ${range.toExclusive}` : Prisma.empty}`;
}

type Metric = 'works' | 'versions' | 'submissions';

/** The FROM clause, the group key and the date column of a metric for one way of grouping. */
function sourceFor(metric: Metric, groupBy: GroupBy) {
  const period = groupBy === 'month' || groupBy === 'week' ? groupBy : null;
  switch (metric) {
    case 'works':
      return {
        from:
          groupBy === 'site'
            ? Prisma.sql`"Work" w JOIN "Submission" s ON s.work_id = w.id`
            : Prisma.sql`"Work" w`,
        date: 'w.date_created',
        key: period
          ? bucket('w.date_created', period)
          : Prisma.raw(groupBy === 'site' ? 's.site_id' : 'w.created_by_id'),
        // a work submitted to a site twice is one work of that site
        count: Prisma.raw(groupBy === 'site' ? 'count(DISTINCT w.id)' : 'count(*)'),
      };
    case 'versions':
      return {
        from:
          groupBy === 'site'
            ? Prisma.sql`"WorkVersion" v JOIN "Submission" s ON s.work_id = v.work_id`
            : groupBy === 'user'
              ? Prisma.sql`"WorkVersion" v JOIN "Work" w ON w.id = v.work_id`
              : Prisma.sql`"WorkVersion" v`,
        date: 'v.date_created',
        key: period
          ? bucket('v.date_created', period)
          : Prisma.raw(groupBy === 'site' ? 's.site_id' : 'w.created_by_id'),
        count: Prisma.raw(groupBy === 'site' ? 'count(DISTINCT v.id)' : 'count(*)'),
      };
    case 'submissions':
      return {
        // a submission can have no work: LEFT JOIN keeps it, with no creator
        from:
          groupBy === 'user'
            ? Prisma.sql`"Submission" s LEFT JOIN "Work" w ON w.id = s.work_id`
            : Prisma.sql`"Submission" s`,
        date: 's.date_created',
        key: period
          ? bucket('s.date_created', period)
          : Prisma.raw(groupBy === 'site' ? 's.site_id' : 'w.created_by_id'),
        count: Prisma.raw('count(*)'),
      };
  }
}

type GroupedRow = { key: string | null; count: number };

/** A count per group, or one count over everything when `grouped` is false. */
async function countMetric(
  prisma: Db,
  metric: 'works' | 'versions',
  groupBy: GroupBy,
  range: ReturnType<typeof dateRangeBounds>,
  grouped: boolean,
): Promise<GroupedRow[]> {
  const src = sourceFor(metric, groupBy);
  if (!grouped) {
    return prisma.$queryRaw<GroupedRow[]>`
      SELECT NULL::text AS key, ${src.count}::int AS count
      FROM ${src.from}
      WHERE TRUE ${inRange(src.date, range)}`;
  }
  return prisma.$queryRaw<GroupedRow[]>`
    SELECT ${src.key} AS key, ${src.count}::int AS count
    FROM ${src.from}
    WHERE TRUE ${inRange(src.date, range)}
    GROUP BY 1`;
}

type SubmissionRow = GroupedRow & { works_submitted: number };

async function submissionMetric(
  prisma: Db,
  groupBy: GroupBy,
  range: ReturnType<typeof dateRangeBounds>,
  grouped: boolean,
): Promise<SubmissionRow[]> {
  const src = sourceFor('submissions', groupBy);
  if (!grouped) {
    return prisma.$queryRaw<SubmissionRow[]>`
      SELECT NULL::text AS key, count(*)::int AS count, count(DISTINCT s.work_id)::int AS works_submitted
      FROM ${src.from}
      WHERE TRUE ${inRange(src.date, range)}`;
  }
  return prisma.$queryRaw<SubmissionRow[]>`
    SELECT ${src.key} AS key, count(*)::int AS count, count(DISTINCT s.work_id)::int AS works_submitted
    FROM ${src.from}
    WHERE TRUE ${inRange(src.date, range)}
    GROUP BY 1`;
}

type StatusRow = GroupedRow & { status: string };

/** A submission's status is its newest version's; one with no version is counted as NONE. */
async function statusMetric(
  prisma: Db,
  groupBy: GroupBy,
  range: ReturnType<typeof dateRangeBounds>,
  grouped: boolean,
): Promise<StatusRow[]> {
  const src = sourceFor('submissions', groupBy);
  const latest = Prisma.sql`LEFT JOIN LATERAL (
      SELECT sv.status FROM "SubmissionVersion" sv
      WHERE sv.submission_id = s.id
      ORDER BY sv.date_created DESC, sv.id DESC
      LIMIT 1
    ) lv ON TRUE`;
  if (!grouped) {
    return prisma.$queryRaw<StatusRow[]>`
      SELECT NULL::text AS key, COALESCE(lv.status, 'NONE') AS status, count(*)::int AS count
      FROM ${src.from} ${latest}
      WHERE TRUE ${inRange(src.date, range)}
      GROUP BY 2`;
  }
  return prisma.$queryRaw<StatusRow[]>`
    SELECT ${src.key} AS key, COALESCE(lv.status, 'NONE') AS status, count(*)::int AS count
    FROM ${src.from} ${latest}
    WHERE TRUE ${inRange(src.date, range)}
    GROUP BY 1, 2`;
}

async function dbGetNames(prisma: Db, groupBy: GroupBy, keys: string[]) {
  const names = new Map<string, NameInfo>();
  if (keys.length === 0) return names;
  if (groupBy === 'user') {
    const users = await prisma.user.findMany({
      where: { id: { in: keys } },
      select: { id: true, display_name: true, email: true },
    });
    for (const user of users) {
      names.set(user.id, {
        label: user.display_name || user.email || user.id,
        secondary: user.display_name ? (user.email ?? user.id) : user.id,
      });
    }
  } else if (groupBy === 'site') {
    const sites = await prisma.site.findMany({
      where: { id: { in: keys } },
      select: { id: true, name: true, title: true },
    });
    for (const site of sites)
      names.set(site.id, { label: site.title || site.name, secondary: site.name });
  }
  return names;
}

/** The raw per-metric results, for the groups and for the range as a whole. */
export async function dbGetRawWorkDistribution(
  prisma: Db,
  params: WorkDistributionParams,
): Promise<RawDistribution> {
  const range = dateRangeBounds(params);
  const { groupBy } = params;
  const [works, versions, submissions, statuses, tWorks, tVersions, tSubmissions, tStatuses] =
    await Promise.all([
      countMetric(prisma, 'works', groupBy, range, true),
      countMetric(prisma, 'versions', groupBy, range, true),
      submissionMetric(prisma, groupBy, range, true),
      statusMetric(prisma, groupBy, range, true),
      // totals: distinct over the range, not a sum of the groups
      countMetric(prisma, 'works', groupBy, range, false),
      countMetric(prisma, 'versions', groupBy, range, false),
      submissionMetric(prisma, groupBy, range, false),
      statusMetric(prisma, groupBy, range, false),
    ]);
  const keyCount = (row: GroupedRow): KeyCount => ({ key: row.key, count: row.count });
  return {
    works: works.map(keyCount),
    versions: versions.map(keyCount),
    submissions: submissions.map((row): SubmissionCount => ({
      ...keyCount(row),
      worksSubmitted: row.works_submitted,
    })),
    statuses: statuses.map((row): StatusCount => ({ ...keyCount(row), status: row.status })),
    totals: {
      works: tWorks[0]?.count ?? 0,
      versions: tVersions[0]?.count ?? 0,
      submissions: tSubmissions[0]?.count ?? 0,
      worksSubmitted: tSubmissions[0]?.works_submitted ?? 0,
      statuses: tStatuses.map((row) => ({ status: row.status, count: row.count })),
    },
  };
}

export async function dbGetWorkDistribution(params: WorkDistributionParams): Promise<Distribution> {
  const prisma = await getPrismaClient();
  if (!prisma) throw new Error('Database is not available');
  const raw = await dbGetRawWorkDistribution(prisma, params);
  const keys = [
    ...new Set(
      [...raw.works, ...raw.versions, ...raw.submissions]
        .map((row) => row.key)
        .filter((key): key is string => key !== null),
    ),
  ];
  const names = await dbGetNames(prisma, params.groupBy, keys);
  return buildDistribution(params.groupBy, raw, names);
}
