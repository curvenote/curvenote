import { uuidv7 as uuid } from 'uuidv7';
import { formatDate, normalizeExplicitTags } from '@curvenote/common';
import type { Context } from '../../../context.server.js';
import type { CreateWorkVersion } from '../../../db.types.js';
import { getPrismaClient } from '../../../prisma.server.js';
import {
  error401,
  error403,
  error404,
  isMystCdnContentSource,
  site,
  work as workScopes,
} from '@curvenote/scms-core/server';
import {
  dbGetUserWorkRoles,
  dbGetWorkForUser,
  formatWorkDTO,
  getWorkFromSubmission,
} from '../get.server.js';
import { userHasWorkScope } from '../../../scopes.helpers.server.js';
import { getCreateWorkVersionDataFromMyst } from '../create.server.js';
import { mergeWorkContains, resolveVersionContains } from '../contains.server.js';
import { ActivityType } from '@curvenote/scms-db';
import { assertCanAttachCdnKey } from '../../../uploads/commitAccess.server.js';

export async function dbCreateWorkVersionAndUpdateWork(
  workId: string,
  data: CreateWorkVersion,
  userId: string,
) {
  const date_created = formatDate();
  const prisma = await getPrismaClient();
  const workVersionId = uuid();
  const versionTags = normalizeExplicitTags(data.tags);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.work.findUnique({
      where: { id: workId },
      select: { doi: true, contains: true },
    });
    if (!existing) throw error404();
    const versionContains = resolveVersionContains(data.contains);
    const workContains = mergeWorkContains(existing.contains, versionContains);
    const work = await tx.work.update({
      where: { id: workId },
      data: {
        date_modified: date_created,
        doi: existing.doi ?? data.doi ?? undefined,
        contains: { set: workContains },
        versions: {
          create: [
            {
              id: workVersionId,
              date_created,
              date_modified: date_created,
              cdn_key: data.cdn_key,
              cdn: data.cdn,
              title: data.title ?? 'Untitled',
              description: data.description,
              authors: data.authors ?? [],
              author_details: data.author_details,
              date: data.date,
              doi: data.doi,
              canonical: data.canonical,
              tags: versionTags,
              contains: versionContains,
              metadata: data.metadata ?? undefined,
            },
          ],
        },
      },
      include: {
        versions: {
          // include the latest version only
          orderBy: {
            date_created: 'desc',
          },
          take: 1,
        },
      },
    });
    await tx.activity.create({
      data: {
        id: uuid(),
        date_created,
        date_modified: date_created,
        activity_type: ActivityType.WORK_VERSION_ADDED,
        activity_by: {
          connect: {
            id: userId,
          },
        },
        work: {
          connect: {
            id: workId,
          },
        },
        work_version: {
          connect: {
            id: workVersionId,
          },
        },
      },
      select: { id: true },
    });
    return work;
  });
}

export default async function (
  ctx: Context,
  workId: string,
  data: CreateWorkVersion,
  submissionId?: string,
) {
  if (!ctx.user) throw error401();
  const memberWork = await dbGetWorkForUser(ctx.user, workId);
  let existingWork: typeof memberWork = null;
  if (memberWork) {
    // Owners and Contributors can add versions; Viewers cannot
    const workRoles = await dbGetUserWorkRoles(ctx.user.id, workId);
    const user = { ...ctx.user, work_roles: workRoles };
    if (userHasWorkScope(user, workScopes.id.update, workId)) existingWork = memberWork;
  }
  if (!existingWork && submissionId) {
    // Get existing work via submission permissions; throw if access denied
    try {
      ({ work: existingWork } = await getWorkFromSubmission(
        ctx,
        workId,
        submissionId,
        site.submissions.versions.create,
      ));
    } catch (e) {
      // A member who can't add versions gets 403, not the submission path's 404
      if (!memberWork || (e as Response).status !== 404) throw e;
    }
  }
  if (!existingWork) throw memberWork ? error403() : error404();

  // A key is attached lower-cased, so an upper-case copy of a UUID is the same key
  const cdnKey = data.cdn_key?.toLowerCase();
  let mergedData: CreateWorkVersion = cdnKey == null ? data : { ...data, cdn_key: cdnKey };
  const cdn = data.cdn;
  // The key comes from the request: only one the caller could commit to, checked
  // before its config is read
  if (cdnKey != null) await assertCanAttachCdnKey(ctx, cdn ?? '', cdnKey);
  if (
    typeof cdn === 'string' &&
    typeof cdnKey === 'string' &&
    isMystCdnContentSource(data.contains)
  ) {
    const mystData = await getCreateWorkVersionDataFromMyst(
      ctx,
      { cdn, key: cdnKey },
      {
        canonical: true,
      },
    );
    mergedData = { ...data, ...mystData };
  }

  mergedData.cdn = mergedData.cdn
    ? mergedData.cdn?.endsWith('/')
      ? mergedData.cdn
      : `${mergedData.cdn}/`
    : undefined;

  const work = await dbCreateWorkVersionAndUpdateWork(workId, mergedData, ctx.user.id);
  const dto = formatWorkDTO(ctx, work, work.versions[0], submissionId);
  return dto;
}
