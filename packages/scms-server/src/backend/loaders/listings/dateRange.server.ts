import { Prisma } from '@curvenote/scms-db';
import { toExclusiveDateUpperBound } from '@curvenote/scms-core/server';

type DateRange = { from?: string; to?: string };

/**
 * Conditions for a listing's `from` / `to` window on an ISO-string date
 * column; `to` includes its whole day. `column` is a literal from the
 * caller's query (`s.date_created`), never user input.
 */
export function dateRangeSql(column: string, { from, to }: DateRange): Prisma.Sql[] {
  const col = Prisma.raw(column);
  return [
    ...(from ? [Prisma.sql`${col} >= ${from}`] : []),
    ...(to ? [Prisma.sql`${col} < ${toExclusiveDateUpperBound(to)}`] : []),
  ];
}
