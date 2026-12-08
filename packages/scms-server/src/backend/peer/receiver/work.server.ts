import { formatDate } from '@curvenote/common';
import { ActivityType, WorkRole, type Prisma } from '@curvenote/scms-db';
import type { PeerWorkFields } from '@curvenote/scms-peer';
import { uuidv7 } from 'uuidv7';
import { draftUploadVersionContains } from '../../loaders/works/contains.server.js';

export type ReceivedWork = { ownerId: string; fields: PeerWorkFields; cdn: string | null };

type WorkRows = { workId: string; workVersionId: string };

function workVersionRow(work: ReceivedWork, date: string) {
  const { fields } = work;
  return {
    id: uuidv7(),
    date_created: date,
    date_modified: date,
    cdn: work.cdn,
    cdn_key: uuidv7(),
    title: fields.title,
    description: fields.description,
    authors: fields.authors,
    author_details: fields.author_details as Prisma.InputJsonValue[],
    date: fields.date,
    doi: null,
    canonical: null,
    tags: [],
    contains: draftUploadVersionContains(),
    metadata: {},
  };
}

async function recordActivity(
  tx: Prisma.TransactionClient,
  activity: WorkRows & { ownerId: string; type: ActivityType },
) {
  const date = formatDate();
  await tx.activity.create({
    data: {
      id: uuidv7(),
      date_created: date,
      date_modified: date,
      activity_by: { connect: { id: activity.ownerId } },
      activity_type: activity.type,
      work: { connect: { id: activity.workId } },
      work_version: { connect: { id: activity.workVersionId } },
    },
    select: { id: true },
  });
}

export async function createReceivedWork(
  tx: Prisma.TransactionClient,
  work: ReceivedWork,
): Promise<WorkRows> {
  const date = formatDate();
  const version = workVersionRow(work, date);
  const workId = uuidv7();
  await tx.work.create({
    data: {
      id: workId,
      date_created: date,
      date_modified: date,
      contains: version.contains,
      doi: null,
      created_by: { connect: { id: work.ownerId } },
      versions: { create: [version] },
      work_users: {
        create: [
          {
            id: uuidv7(),
            date_created: date,
            date_modified: date,
            user: { connect: { id: work.ownerId } },
            role: WorkRole.OWNER,
          },
        ],
      },
    },
    select: { id: true },
  });
  const rows = { workId, workVersionId: version.id };
  await recordActivity(tx, { ...rows, ownerId: work.ownerId, type: ActivityType.NEW_WORK });
  return rows;
}

export async function addReceivedWorkVersion(
  tx: Prisma.TransactionClient,
  { workId, work }: { workId: string; work: ReceivedWork },
): Promise<WorkRows> {
  const date = formatDate();
  const version = workVersionRow(work, date);
  await tx.work.update({
    where: { id: workId },
    data: { date_modified: date, versions: { create: [version] } },
    select: { id: true },
  });
  const rows = { workId, workVersionId: version.id };
  await recordActivity(tx, {
    ...rows,
    ownerId: work.ownerId,
    type: ActivityType.WORK_VERSION_ADDED,
  });
  return rows;
}
