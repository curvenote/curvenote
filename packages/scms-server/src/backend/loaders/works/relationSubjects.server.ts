import {
  canonicalWorkRelationTerm,
  type WorkRelationEnd,
  type WorkRelationIdentifierType,
} from '@curvenote/common';
import { Prisma } from '@curvenote/scms-db';
import { getWorksListingPrismaClient } from '../../prisma.server.js';

/**
 * The subjects of a relation: the distinct things that have a given relation, with how many objects
 * each has and when its newest object was published. A term reads as "subject term object", so with
 * `hasReview` the subjects are the preprints (the edges' `to` end) and with `isReviewOf` they are the
 * reviews (the `from` end). Either end can be a hosted work or an identifier; nothing here assumes
 * which.
 *
 * A hosted end counts only when its work is published on a site that is public and not external, the
 * rule `/v1/relations` uses, so the answer is the same for every caller.
 */

/** Sort by each subject's newest publication date at either end of its edges. */
export type RelationSubjectsSort = 'latest_desc' | 'latest_asc';

export type RelationSubjectsQuery = {
  /** Any term in the vocabulary, forward or inverse. */
  relation: string;
  /** Only objects that are works published on this site. */
  objectSite?: string;
  /** Only subjects that are works published on this site. An identifier never matches. */
  subjectSite?: string;
  sort: RelationSubjectsSort;
  /** From 0. */
  page: number;
  limit: number;
};

/** One subject: a hosted work or an identifier. */
export type RelationSubjectRow = (
  { workId: string } | { identifier: { type: WorkRelationIdentifierType; value: string } }
) & {
  /** How many distinct objects it has under the relation (not how many edges). */
  count: number;
  /**
   * The newest publication date of the subject or any of its objects, counting only hosted ends that
   * passed the site filters. A preprint with three reviews sorts by its newest review. Every edge has
   * a hosted end, so this is null only when no publication has a date.
   */
  latest: string | null;
};

type SubjectRowDBO = {
  subject_work_id: string | null;
  subject_identifier_type: string | null;
  subject_identifier: string | null;
  object_count: number;
  latest: string | null;
};

/** The column of one end of an edge, from a fixed list, so it is safe to put in SQL. */
function column(end: WorkRelationEnd, name: 'work_id' | 'identifier' | 'identifier_type') {
  return Prisma.raw(`r."${end}_${name}"`);
}

/**
 * The public publications of one end's work, as a join: every published version on a site that is
 * public and not external (and on `siteName`, if given). Written as joins, not a subquery per edge,
 * so the planner can start from the site when one is given (`Submission.site_id`) and touch only
 * that site's edges. `alias` comes from a fixed list.
 */
function publicationsJoin(alias: 'obj' | 'subj', siteName?: string): Prisma.Sql {
  const [wv, sv, s, si] = ['wv', 'sv', 's', 'si'].map((t) => Prisma.raw(`${alias}_${t}`));
  return Prisma.sql`(
    "WorkVersion" ${wv}
    INNER JOIN "SubmissionVersion" ${sv} ON ${sv}.work_version_id = ${wv}.id AND ${sv}.status = ${'PUBLISHED'}
    INNER JOIN "Submission" ${s} ON ${s}.id = ${sv}.submission_id
    INNER JOIN "Site" ${si} ON ${si}.id = ${s}.site_id AND ${si}.private = false AND ${si}.external = false
      ${siteName ? Prisma.sql`AND ${si}.name = ${siteName}` : Prisma.empty}
  )`;
}

/**
 * One row per subject, in no order: `GROUP BY` over the edges of the relation, keeping only the
 * edges whose hosted ends are public (and on the `*_site` filters). An end with a site filter must be
 * a work on that site (an inner join); without one, it is an identifier or a public work.
 */
function subjectGroupsSql(query: RelationSubjectsQuery): Prisma.Sql | null {
  const canonical = canonicalWorkRelationTerm(query.relation);
  if (!canonical) return null;
  // "A hasReview B" is stored as "B isReviewOf A": a reversed term lists the stored `to` end.
  const subject: WorkRelationEnd = canonical.reversed ? 'to' : 'from';
  const object: WorkRelationEnd = canonical.reversed ? 'from' : 'to';
  const [subjectWork, objectWork] = [column(subject, 'work_id'), column(object, 'work_id')];
  const joinKind = (site?: string) => Prisma.raw(site ? 'INNER JOIN' : 'LEFT JOIN');
  const hostedIsPublic = (work: Prisma.Sql, site: Prisma.Sql, filtered?: string) =>
    filtered ? Prisma.empty : Prisma.sql`AND (${work} IS NULL OR ${site}.id IS NOT NULL)`;

  return Prisma.sql`
    SELECT
      ${subjectWork} AS subject_work_id,
      ${column(subject, 'identifier_type')} AS subject_identifier_type,
      ${column(subject, 'identifier')} AS subject_identifier,
      COUNT(DISTINCT COALESCE(
        ${objectWork},
        ${column(object, 'identifier_type')} || ':' || ${column(object, 'identifier')}
      ))::int AS object_count,
      GREATEST(MAX(obj_s.date_published), MAX(subj_s.date_published)) AS latest
    FROM "WorkRelation" r
    ${joinKind(query.objectSite)} ${publicationsJoin('obj', query.objectSite)} ON obj_wv.work_id = ${objectWork}
    ${joinKind(query.subjectSite)} ${publicationsJoin('subj', query.subjectSite)} ON subj_wv.work_id = ${subjectWork}
    WHERE r.type = ${canonical.type}
      ${hostedIsPublic(objectWork, Prisma.raw('obj_si'), query.objectSite)}
      ${hostedIsPublic(subjectWork, Prisma.raw('subj_si'), query.subjectSite)}
    GROUP BY 1, 2, 3
  `;
}

function formatRow(row: SubjectRowDBO): RelationSubjectRow {
  const counts = { count: Number(row.object_count), latest: row.latest };
  if (row.subject_work_id) return { workId: row.subject_work_id, ...counts };
  return {
    identifier: {
      type: row.subject_identifier_type as WorkRelationIdentifierType,
      value: row.subject_identifier!,
    },
    ...counts,
  };
}

/**
 * A page of a relation's subjects, and how many there are. Paginated in the database, in one query:
 * the total is a window count over the groups. Only a page past the end runs a second, count-only
 * query, since it returns no row to carry the total.
 *
 * Subjects with the same `latest` are ordered by the subject (its work id, or its identifier), and
 * subjects with no `latest` come last in either direction.
 * @returns null for a term outside the vocabulary
 */
export async function dbListRelationSubjects(
  query: RelationSubjectsQuery,
): Promise<{ items: RelationSubjectRow[]; total: number } | null> {
  const groups = subjectGroupsSql(query);
  if (!groups) return null;
  const prisma = await getWorksListingPrismaClient();

  const offset = query.page * query.limit;
  const direction = query.sort === 'latest_asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  const rows = await prisma.$queryRaw<(SubjectRowDBO & { total: number })[]>`
    SELECT g.*, COUNT(*) OVER ()::int AS total FROM (${groups}) g
    ORDER BY
      g.latest ${direction} NULLS LAST,
      COALESCE(g.subject_work_id, g.subject_identifier_type || ':' || g.subject_identifier) ASC
    LIMIT ${query.limit} OFFSET ${offset}
  `;
  if (rows.length > 0) return { items: rows.map(formatRow), total: Number(rows[0].total) };
  if (offset === 0) return { items: [], total: 0 };
  const [{ total }] = await prisma.$queryRaw<{ total: number }[]>`
    SELECT COUNT(*)::int AS total FROM (${groups}) g
  `;
  return { items: [], total };
}
