import { Prisma } from '@curvenote/scms-db';

type ListingPage = { page: number; perPage: number };

/** `LIMIT … OFFSET …` for a listing's 1-based `page` of `perPage` rows. */
export function listingPageSql({ page, perPage }: ListingPage): Prisma.Sql {
  return Prisma.sql`LIMIT ${perPage} OFFSET ${(page - 1) * perPage}`;
}
