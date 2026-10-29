import { uuidv7 as uuid } from 'uuidv7';
import { formatDate } from '@curvenote/common';
import { ActivityType } from '@curvenote/scms-db';
import type { Prisma } from '@curvenote/scms-db';

type AddKindToCollectionInput = {
  kindId: string;
  collectionId: string;
  userId: string;
};

export async function dbAddKindToCollection(
  tx: Prisma.TransactionClient,
  { kindId, collectionId, userId }: AddKindToCollectionInput,
) {
  const timestamp = formatDate();
  const kindInCollection = await tx.kindsInCollections.create({
    data: {
      id: uuid(),
      date_created: timestamp,
      date_modified: timestamp,
      kind_id: kindId,
      collection_id: collectionId,
    },
  });

  await tx.activity.create({
    data: {
      id: uuid(),
      date_created: timestamp,
      date_modified: timestamp,
      activity_by: { connect: { id: userId } },
      activity_type: ActivityType.COLLECTION_UPDATED,
      collection: { connect: { id: collectionId } },
      kind: { connect: { id: kindId } },
    },
    select: { id: true },
  });

  return kindInCollection;
}
