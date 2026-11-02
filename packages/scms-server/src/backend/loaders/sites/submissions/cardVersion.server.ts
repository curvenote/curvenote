import { Prisma } from '@curvenote/scms-db';
import { UNFINISHED_VERSION_STATUSES } from '@curvenote/scms-core/server';

/**
 * Statuses a listing card can show. The card shows the newest version in one of these
 * statuses, or the newest version when there is none: the same version the details page
 * resolves from `findImportantVersions` as `active ?? published ?? 0`. So a newer
 * UNPUBLISHED / REJECTED / RETRACTED version does not hide the latest PUBLISHED one.
 */
export const LISTING_CARD_STATUSES = ['PENDING', 'APPROVED', 'PUBLISHED'];

/**
 * `ORDER BY` that puts the card's version first among one submission's versions. Unfinished
 * versions rank last, and a listed submission always has a finished one, so the card never
 * shows them.
 * `alias` is the caller's `SubmissionVersion` alias (`sv`), never user input.
 */
export function cardVersionOrderSql(alias: string): Prisma.Sql {
  const sv = Prisma.raw(alias);
  return Prisma.sql`(${sv}.status NOT IN (${Prisma.join(UNFINISHED_VERSION_STATUSES)})) DESC, (${sv}.status IN (${Prisma.join(LISTING_CARD_STATUSES)})) DESC, ${sv}.date_created DESC`;
}
