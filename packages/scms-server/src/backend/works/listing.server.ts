import { Prisma, type WorkRole } from '@curvenote/scms-db';
import { UNFINISHED_VERSION_STATUSES } from '@curvenote/scms-core/server';
import { getPrismaClient } from '../prisma.server.js';
import { escapeIlikePattern } from '../loaders/sites/submissions/search.server.js';

/**
 * The SQL behind the My Works listing and the Drafts page. The two pages are complements: a work
 * the user holds a role on shows on exactly one of them.
 *
 * Drafts lists a work when
 *  1. every work version is a draft (`allWorkVersionsDraftSql`), or
 *  2. it has one work version and one submission whose versions are all INCOMPLETE
 *     (`incompleteOnlySubmissionWorkSql`): a submission that was never finished, such as a CLI
 *     preview. A DRAFT submission version doesn't count: its users are still working on it.
 *
 * `alias` is the `Work` table alias in the caller's query; pass a literal.
 */

export function userWorkSql(alias: string, userId: string): Prisma.Sql {
  const w = Prisma.raw(alias);
  return Prisma.sql`EXISTS (
    SELECT 1 FROM "WorkUser" wu WHERE wu.work_id = ${w}.id AND wu.user_id = ${userId}
  )`;
}

/** True when the work has no work version that is not a draft (none at all included). */
export function allWorkVersionsDraftSql(alias: string): Prisma.Sql {
  const w = Prisma.raw(alias);
  return Prisma.sql`NOT EXISTS (
    SELECT 1 FROM "WorkVersion" wv WHERE wv.work_id = ${w}.id AND wv.draft = FALSE
  )`;
}

export function incompleteOnlySubmissionWorkSql(alias: string): Prisma.Sql {
  const w = Prisma.raw(alias);
  return Prisma.sql`(
    (SELECT COUNT(*) FROM "WorkVersion" wv WHERE wv.work_id = ${w}.id) = 1
    AND (SELECT COUNT(*) FROM "Submission" s WHERE s.work_id = ${w}.id) = 1
    AND NOT EXISTS (
      SELECT 1 FROM "Submission" s
      JOIN "SubmissionVersion" sv ON sv.submission_id = s.id
      WHERE s.work_id = ${w}.id AND sv.status <> 'INCOMPLETE'
    )
  )`;
}

/** Works the Drafts page lists, and My Works hides. */
export function draftWorkSql(alias: string): Prisma.Sql {
  return Prisma.sql`(${allWorkVersionsDraftSql(alias)} OR ${incompleteOnlySubmissionWorkSql(alias)})`;
}

/** Substring match on the work's DOI and on title / authors / DOI of its non-draft versions. */
export function workSearchSql(alias: string, q: string): Prisma.Sql {
  const w = Prisma.raw(alias);
  const pattern = `%${escapeIlikePattern(q)}%`;
  return Prisma.sql`(
    ${w}.doi ILIKE ${pattern}
    OR EXISTS (
      SELECT 1 FROM "WorkVersion" wv
      WHERE wv.work_id = ${w}.id
        AND wv.draft = FALSE
        AND (
          wv.title ILIKE ${pattern}
          OR wv.doi ILIKE ${pattern}
          OR immutable_array_to_string(wv.authors, ' ') ILIKE ${pattern}
        )
    )
  )`;
}

/** The work has a submission to one of these sites with at least one finished version. */
function workSubmittedToSitesSql(alias: string, siteNames: string[]): Prisma.Sql {
  const w = Prisma.raw(alias);
  return Prisma.sql`EXISTS (
    SELECT 1 FROM "Submission" s
    JOIN "Site" site ON site.id = s.site_id
    WHERE s.work_id = ${w}.id
      AND site.name IN (${Prisma.join(siteNames)})
      AND EXISTS (
        SELECT 1 FROM "SubmissionVersion" sv
        WHERE sv.submission_id = s.id
          AND sv.status NOT IN (${Prisma.join(UNFINISHED_VERSION_STATUSES)})
      )
  )`;
}

/** The user's highest role on the work is one of `roles` (OWNER > CONTRIBUTOR > VIEWER). */
function userHighestRoleSql(alias: string, userId: string, roles: WorkRole[]): Prisma.Sql {
  const w = Prisma.raw(alias);
  return Prisma.sql`(
    SELECT CASE MIN(CASE wu.role WHEN 'OWNER' THEN 1 WHEN 'CONTRIBUTOR' THEN 2 WHEN 'VIEWER' THEN 3 END)
      WHEN 1 THEN 'OWNER' WHEN 2 THEN 'CONTRIBUTOR' WHEN 3 THEN 'VIEWER' END
    FROM "WorkUser" wu WHERE wu.work_id = ${w}.id AND wu.user_id = ${userId}
  ) IN (${Prisma.join(roles)})`;
}

export type MyWorksListingQuery = {
  page: number;
  perPage: number;
  q?: string;
  siteNames: string[];
  /** Keep works where the user's highest role is one of these; all works when empty or not given. */
  roles?: WorkRole[];
  /** `recent_created` (newest created first) when not given. */
  sort?: MyWorksSort;
};

/** The order for each My Works sort; `id` is added last to break ties. */
const MY_WORKS_DATE_ORDER = {
  recent_created: 'w.date_created DESC',
  oldest_created: 'w.date_created ASC',
  recent_modified: 'w.date_modified DESC, w.date_created DESC',
  oldest_modified: 'w.date_modified ASC, w.date_created ASC',
} as const;

export type MyWorksSort = keyof typeof MY_WORKS_DATE_ORDER;

function myWorksWhereSql(
  userId: string,
  query: Pick<MyWorksListingQuery, 'q' | 'siteNames' | 'roles'>,
) {
  const conds = [userWorkSql('w', userId), Prisma.sql`NOT ${draftWorkSql('w')}`];
  if (query.q) conds.push(workSearchSql('w', query.q));
  if (query.siteNames.length) conds.push(workSubmittedToSitesSql('w', query.siteNames));
  if (query.roles?.length) conds.push(userHighestRoleSql('w', userId, query.roles));
  return Prisma.join(conds, ' AND ');
}

/**
 * One page of the user's My Works ids and the total matching the search, site and role filters.
 * Ordered by `sort`; `id` breaks ties so pages are stable.
 */
export async function dbListMyWorkIds(userId: string, query: MyWorksListingQuery) {
  const prisma = await getPrismaClient();
  const where = myWorksWhereSql(userId, query);
  const dateOrder = Prisma.raw(MY_WORKS_DATE_ORDER[query.sort ?? 'recent_created']);
  const [rows, count] = await Promise.all([
    prisma.$queryRaw<{ id: string }[]>`
      SELECT w.id FROM "Work" w
      WHERE ${where}
      ORDER BY ${dateOrder}, w.id ASC
      LIMIT ${query.perPage} OFFSET ${(query.page - 1) * query.perPage}
    `,
    prisma.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*) AS count FROM "Work" w WHERE ${where}`,
  ]);
  return { ids: rows.map((row) => row.id), total: Number(count[0]?.count ?? 0) };
}

/** Sites the user's My Works have a finished submission to, for the site filter chip. */
export async function dbListMyWorkSites(userId: string) {
  const prisma = await getPrismaClient();
  return prisma.$queryRaw<{ name: string; title: string }[]>`
    SELECT DISTINCT site.name, site.title FROM "Work" w
    JOIN "Submission" s ON s.work_id = w.id
    JOIN "Site" site ON site.id = s.site_id
    WHERE ${myWorksWhereSql(userId, { siteNames: [] })}
      AND EXISTS (
        SELECT 1 FROM "SubmissionVersion" sv
        WHERE sv.submission_id = s.id
          AND sv.status NOT IN (${Prisma.join(UNFINISHED_VERSION_STATUSES)})
      )
    ORDER BY site.title
  `;
}

/** One batch of the user's draft work ids, newest first. */
export async function dbListDraftWorkIds(
  userId: string,
  { skip, take }: { skip: number; take: number },
) {
  const prisma = await getPrismaClient();
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT w.id FROM "Work" w
    WHERE ${userWorkSql('w', userId)} AND ${draftWorkSql('w')}
    ORDER BY w.date_created DESC, w.id ASC
    LIMIT ${take} OFFSET ${skip}
  `;
  return rows.map((row) => row.id);
}
