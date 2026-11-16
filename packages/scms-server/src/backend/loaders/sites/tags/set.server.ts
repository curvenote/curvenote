import type { TagDTO } from '@curvenote/common';
import { uuidv7 } from 'uuidv7';
import { getPrismaClient } from '../../../prisma.server.js';
import {
  assertSubmissionOnSite,
  recordTagActivity,
  touchSubmission,
  validateTagLabel,
} from './assign.server.js';
import { formatTagDTO, type TagRow } from './format.server.js';
import { dbListTagsForSubmission } from './list.server.js';

const TAG_SELECT = { id: true, name: true, label: true } as const;

type RequestedTag = Omit<TagRow, 'id'>;

type RowChange = { tag: TagRow; action: 'added' | 'removed' };

type ReplaceTagsParams = { submissionId: string; userId: string; tags: TagRow[] };

export type SetSubmissionTagsParams = {
  siteId: string;
  submissionId: string;
  userId: string;
  labels: string[];
};

export type TagChange = { tag: TagDTO; action: 'added' | 'removed' };

export type SetSubmissionTagsResult = { tags: TagDTO[]; changes: TagChange[] };

function uniqueByName(requested: RequestedTag[]): RequestedTag[] {
  const byName = new Map<string, RequestedTag>();
  for (const tag of requested) {
    if (!byName.has(tag.name)) {
      byName.set(tag.name, tag);
    }
  }
  return [...byName.values()];
}

async function ensureSiteTags(siteId: string, requested: RequestedTag[]): Promise<TagRow[]> {
  if (requested.length === 0) {
    return [];
  }
  const prisma = await getPrismaClient();
  const dateCreated = new Date().toISOString();
  await prisma.tag.createMany({
    data: requested.map(({ name, label }) => ({
      id: uuidv7(),
      name,
      label,
      date_created: dateCreated,
      site_id: siteId,
    })),
    skipDuplicates: true,
  });
  return prisma.tag.findMany({
    where: { site_id: siteId, name: { in: requested.map((tag) => tag.name) } },
    select: TAG_SELECT,
  });
}

async function replaceSubmissionTags(params: ReplaceTagsParams): Promise<RowChange[]> {
  const { submissionId, userId, tags } = params;
  const tagsById = new Map(tags.map((tag) => [tag.id, tag]));
  const prisma = await getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const timestamp = new Date().toISOString();
    const added = await tx.tagsInSubmissions.createManyAndReturn({
      data: tags.map((tag) => ({
        id: uuidv7(),
        date_created: timestamp,
        tag_id: tag.id,
        submission_id: submissionId,
      })),
      skipDuplicates: true,
      select: { tag_id: true },
    });
    const dropped = await tx.tagsInSubmissions.findMany({
      where: { submission_id: submissionId, tag_id: { notIn: [...tagsById.keys()] } },
      select: { id: true, tag: { select: TAG_SELECT } },
    });
    const changes: RowChange[] = added.map((row) => ({
      tag: tagsById.get(row.tag_id)!,
      action: 'added',
    }));
    for (const row of dropped) {
      const deleted = await tx.tagsInSubmissions.deleteMany({ where: { id: row.id } });
      if (deleted.count > 0) {
        changes.push({ tag: row.tag, action: 'removed' });
      }
    }
    for (const change of changes) {
      await recordTagActivity(tx, submissionId, userId, change.tag, change.action);
    }
    if (changes.length > 0) {
      await touchSubmission(tx, submissionId, timestamp);
    }
    return changes;
  });
}

export async function setSubmissionTags(
  params: SetSubmissionTagsParams,
): Promise<SetSubmissionTagsResult> {
  const { siteId, submissionId, userId, labels } = params;
  const requested = uniqueByName(labels.map(validateTagLabel));
  await assertSubmissionOnSite(siteId, submissionId);

  const siteTags = await ensureSiteTags(siteId, requested);
  const changes = await replaceSubmissionTags({ submissionId, userId, tags: siteTags });

  const tags = (await dbListTagsForSubmission(submissionId)).map(formatTagDTO);
  return {
    tags,
    changes: changes.map(({ tag, action }) => ({ tag: formatTagDTO(tag), action })),
  };
}
