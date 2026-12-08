import { z } from 'zod';

/**
 * The Work distribution report: how its page and its loader read the URL, and how the per-metric
 * results of the database are merged into table rows. Pure: no database, no React.
 */

export const GROUP_BY_VALUES = ['user', 'site', 'month', 'week'] as const;
export type GroupBy = (typeof GROUP_BY_VALUES)[number];
export const DEFAULT_GROUP_BY: GroupBy = 'month';

/** The choices the form shows: the same list the loader accepts. */
export const GROUP_BY_OPTIONS: { value: GroupBy; label: string }[] = [
  { value: 'user', label: 'User' },
  { value: 'site', label: 'Site' },
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
];

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function isCalendarDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** A day as `YYYY-MM-DD`, or empty for an open end. */
const dayOrEmpty = z.union([z.literal(''), z.string().refine(isCalendarDate)]);

export const workDistributionParamsSchema = z.object({
  groupBy: z.enum(GROUP_BY_VALUES),
  from: dayOrEmpty,
  to: dayOrEmpty,
});

export type WorkDistributionParams = {
  groupBy: GroupBy;
  /** Inclusive first day, `YYYY-MM-DD`; null is open-ended. */
  from: string | null;
  /** Inclusive last day, `YYYY-MM-DD`; null is open-ended. */
  to: string | null;
};

function toDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The last 12 months, ending today (UTC). */
export function defaultWorkDistributionParams(now: Date = new Date()): WorkDistributionParams {
  const from = new Date(now);
  from.setUTCFullYear(from.getUTCFullYear() - 1);
  return { groupBy: DEFAULT_GROUP_BY, from: toDay(from), to: toDay(now) };
}

/**
 * Read the report's search params. A param that is missing or invalid falls back to its default,
 * so a bad URL never errors; an empty `from` or `to` is an open end, not a missing one. A range
 * that ends before it starts falls back to the default range.
 */
export function parseWorkDistributionParams(
  searchParams: URLSearchParams,
  now: Date = new Date(),
): WorkDistributionParams {
  const defaults = defaultWorkDistributionParams(now);
  const field = <T extends z.ZodTypeAny>(key: string, schema: T): z.infer<T> | undefined => {
    const raw = searchParams.get(key);
    if (raw === null) return undefined;
    const parsed = schema.safeParse(raw.trim());
    return parsed.success ? parsed.data : undefined;
  };
  const groupBy = field('groupBy', workDistributionParamsSchema.shape.groupBy) ?? defaults.groupBy;
  const from = field('from', workDistributionParamsSchema.shape.from);
  const to = field('to', workDistributionParamsSchema.shape.to);
  const params = {
    groupBy,
    from: from === undefined ? defaults.from : from || null,
    to: to === undefined ? defaults.to : to || null,
  };
  if (params.from && params.to && params.from > params.to) {
    return { groupBy, from: defaults.from, to: defaults.to };
  }
  return params;
}

/** The range as UTC timestamps for the database: `from` inclusive, `toExclusive` the next midnight. */
export function dateRangeBounds(params: Pick<WorkDistributionParams, 'from' | 'to'>): {
  from: Date | null;
  toExclusive: Date | null;
} {
  const from = params.from ? new Date(`${params.from}T00:00:00.000Z`) : null;
  let toExclusive: Date | null = null;
  if (params.to) {
    toExclusive = new Date(`${params.to}T00:00:00.000Z`);
    toExclusive.setUTCDate(toExclusive.getUTCDate() + 1);
  }
  return { from, toExclusive };
}

/** The label of a month or week bucket key (`2026-11`, or the Monday `2026-11-30`). */
export function bucketLabel(groupBy: 'month' | 'week', key: string): string {
  return groupBy === 'week' ? `Week of ${key}` : key;
}

export type KeyCount = { key: string | null; count: number };
export type SubmissionCount = KeyCount & { worksSubmitted: number };
export type StatusCount = KeyCount & { status: string };

/** What the database returns for one report: per group, and over the whole range. */
export type RawDistribution = {
  works: KeyCount[];
  versions: KeyCount[];
  submissions: SubmissionCount[];
  statuses: StatusCount[];
  /** Distinct over the range: for site grouping a work in two sites counts once here. */
  totals: {
    works: number;
    versions: number;
    submissions: number;
    worksSubmitted: number;
    statuses: { status: string; count: number }[];
  };
};

export type NameInfo = { label: string; secondary?: string | null };

export type DistributionRow = {
  key: string | null;
  label: string;
  secondary: string | null;
  works: number;
  versions: number;
  submissions: number;
  worksSubmitted: number;
  byStatus: Record<string, number>;
};

export type Distribution = {
  groupBy: GroupBy;
  rows: DistributionRow[];
  totals: DistributionRow;
  /** Every status value that occurs, in a stable order. */
  statuses: string[];
};

const emptyRow = (
  key: string | null,
  label: string,
  secondary: string | null,
): DistributionRow => ({
  key,
  label,
  secondary,
  works: 0,
  versions: 0,
  submissions: 0,
  worksSubmitted: 0,
  byStatus: {},
});

/** A submission with no work has no creator to attribute it to when grouping by user. */
const NO_WORK_LABEL = 'No work';

/**
 * Merge the per-metric results into one row per group, plus a totals row taken from the
 * distinct counts rather than summed. User and site groups are ordered by works created;
 * month and week groups run oldest first.
 */
export function buildDistribution(
  groupBy: GroupBy,
  raw: RawDistribution,
  names: ReadonlyMap<string, NameInfo> = new Map(),
): Distribution {
  const rows = new Map<string, DistributionRow>();
  const rowFor = (key: string | null): DistributionRow => {
    const id = key ?? '';
    let row = rows.get(id);
    if (!row) {
      let label: string;
      let secondary: string | null = null;
      if (key === null) {
        label = NO_WORK_LABEL;
      } else if (groupBy === 'month' || groupBy === 'week') {
        label = bucketLabel(groupBy, key);
      } else {
        const name = names.get(key);
        label = name?.label ?? key;
        secondary = name?.secondary ?? null;
      }
      row = emptyRow(key, label, secondary);
      rows.set(id, row);
    }
    return row;
  };

  for (const item of raw.works) rowFor(item.key).works = item.count;
  for (const item of raw.versions) rowFor(item.key).versions = item.count;
  for (const item of raw.submissions) {
    const row = rowFor(item.key);
    row.submissions = item.count;
    row.worksSubmitted = item.worksSubmitted;
  }
  const statusSet = new Set<string>();
  for (const item of raw.statuses) {
    statusSet.add(item.status);
    rowFor(item.key).byStatus[item.status] = item.count;
  }
  for (const item of raw.totals.statuses) statusSet.add(item.status);

  const sorted = [...rows.values()];
  if (groupBy === 'month' || groupBy === 'week') {
    sorted.sort((a, b) => (a.key ?? '').localeCompare(b.key ?? ''));
  } else {
    sorted.sort((a, b) => b.works - a.works || a.label.localeCompare(b.label));
  }

  const totals = emptyRow(null, 'Total', null);
  totals.works = raw.totals.works;
  totals.versions = raw.totals.versions;
  totals.submissions = raw.totals.submissions;
  totals.worksSubmitted = raw.totals.worksSubmitted;
  for (const item of raw.totals.statuses) totals.byStatus[item.status] = item.count;

  return { groupBy, rows: sorted, totals, statuses: [...statusSet].sort() };
}
