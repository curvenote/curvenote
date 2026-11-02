import { Prisma } from '@curvenote/scms-db';
import { UNFINISHED_VERSION_STATUSES } from '@curvenote/scms-core/server';

/**
 * Escape only the ILIKE escape character itself (`\`) so a user-supplied
 * backslash matches literally. `%` and `_` are intentionally passed through
 * to Postgres — the help popover next to the search box documents that they
 * act as ILIKE wildcards (any sequence / any single character respectively).
 */
export function escapeIlikePattern(q: string): string {
  return q.replace(/\\/g, '\\\\');
}

/**
 * Substring match across every finished version's title / authors / DOI, the
 * underlying work's DOI, and a DOI registered on the submission itself.
 * `alias` is the `Submission` table alias in the caller's query; pass a literal.
 *
 * `immutable_array_to_string(authors, ' ')` MUST exactly match the
 * expression index in the trigram migration for the planner to use it.
 * The wrapper exists because the built-in `array_to_string` is STABLE
 * (so it can't be used in a functional index); see the migration header
 * for the full rationale.
 */
export function submissionSearchSql(alias: string, q: string): Prisma.Sql {
  const s = Prisma.raw(alias);
  const pattern = `%${escapeIlikePattern(q)}%`;
  return Prisma.sql`(
    ${s}.doi ILIKE ${pattern}
    OR EXISTS (
      SELECT 1
      FROM "SubmissionVersion" sv
      JOIN "WorkVersion" wv ON wv.id = sv.work_version_id
      LEFT JOIN "Work" w ON w.id = wv.work_id
      WHERE sv.submission_id = ${s}.id
        AND sv.status NOT IN (${Prisma.join(UNFINISHED_VERSION_STATUSES)})
        AND (
          wv.title ILIKE ${pattern}
          OR wv.doi ILIKE ${pattern}
          OR w.doi ILIKE ${pattern}
          OR immutable_array_to_string(wv.authors, ' ') ILIKE ${pattern}
        )
    )
  )`;
}
