import type { Prisma } from '@curvenote/scms-db';

type Reader = Pick<Prisma.TransactionClient, 'submissionKind'>;

const KIND_SELECT = {
  id: true,
  name: true,
  content: true,
  default: true,
  doi_content_type: true,
} as const;

export function dbGetSiteKinds(client: Reader, siteId: string) {
  return client.submissionKind.findMany({
    where: { site_id: siteId },
    select: KIND_SELECT,
    orderBy: { name: 'asc' },
  });
}
