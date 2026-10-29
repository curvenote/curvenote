import type { Prisma } from '@curvenote/scms-db';
import type { CategorizeCollection, CategorizeKind } from '@curvenote/scms-core';
import { getPrismaClient } from '../../../../prisma.server.js';

type Titled = { id: string; name: string; content: unknown };

export const categorizeCollectionOrder: Prisma.CollectionOrderByWithRelationInput[] = [
  { default: 'desc' },
  { date_created: 'asc' },
];

const kindOrder: Prisma.SubmissionKindOrderByWithRelationInput[] = [
  { default: 'desc' },
  { date_created: 'asc' },
];

function title(item: Titled): string | undefined {
  const value = (item.content as { title?: unknown } | null)?.title;
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function toKind(kind: Titled): CategorizeKind {
  return { id: kind.id, name: kind.name, title: title(kind) };
}

export async function dbGetCategorizeData(
  siteId: string,
  tx?: Prisma.TransactionClient,
): Promise<{
  collections: CategorizeCollection[];
  siteKinds: CategorizeKind[];
}> {
  const prisma = tx ?? (await getPrismaClient());
  const collections = await prisma.collection.findMany({
    where: { site_id: siteId },
    orderBy: categorizeCollectionOrder,
    include: {
      kindsInCollection: {
        include: { kind: true },
        orderBy: kindOrder.map((order) => ({ kind: order })),
      },
    },
  });
  const kinds = await prisma.submissionKind.findMany({
    where: { site_id: siteId },
    orderBy: kindOrder,
  });
  return {
    collections: collections.map((collection) => ({
      id: collection.id,
      name: collection.name,
      title: title(collection),
      open: collection.open,
      kinds: collection.kindsInCollection.map(({ kind }) => toKind(kind)),
    })),
    siteKinds: kinds.map(toKind),
  };
}
