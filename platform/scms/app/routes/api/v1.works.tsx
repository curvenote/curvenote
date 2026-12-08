import type { Route } from './+types/v1.works';
import {
  error401,
  error405,
  httpError,
  isMystCdnContentSource,
  scopes,
} from '@curvenote/scms-core';
import {
  readLimitedJsonBody,
  validate,
  withAPISecureContext,
  works,
  getPrismaClient,
  resolveVersionContains,
  assertCanAttachCdnKey,
  requireScopes,
} from '@curvenote/scms-server';
import { formatDate, normalizeExplicitTags } from '@curvenote/common';
import { ActivityType, WorkRole } from '@curvenote/scms-db';
import { uuidv7 as uuid } from 'uuidv7';
import { CreateWorkPostBodySchema } from './v1.works.schema.server';

export async function loader() {
  throw error405();
}

async function dbCreateManualWorkAndVersion(
  userId: string,
  data: {
    title: string;
    description?: string;
    authors?: string[];
    author_details?: Record<string, any>[];
    date?: string;
    doi?: string;
    canonical?: boolean;
    cdn?: string;
    cdn_key?: string;
    metadata?: Record<string, any>;
    tags?: string[];
  },
  key?: string,
  contains?: string[],
) {
  const resolvedContains = resolveVersionContains(contains);
  const date_created = formatDate();
  const workId = uuid();
  const workVersionId = uuid();
  const versionTags = normalizeExplicitTags(data.tags);
  const prisma = await getPrismaClient();
  return prisma.$transaction(async (tx) => {
    const work = await tx.work.create({
      data: {
        id: workId,
        key,
        date_created,
        date_modified: date_created,
        contains: resolvedContains,
        doi: data.doi ?? null,
        created_by: { connect: { id: userId } },
        versions: {
          create: [
            {
              id: workVersionId,
              date_created,
              date_modified: date_created,
              title: data.title,
              description: data.description ?? null,
              authors: data.authors ?? [],
              author_details: data.author_details,
              date: data.date ?? null,
              doi: data.doi ?? null,
              canonical: data.canonical ?? null,
              cdn: data.cdn ?? null,
              cdn_key: data.cdn_key ?? null,
              tags: versionTags,
              contains: resolvedContains,
              metadata: data.metadata ?? undefined,
            },
          ],
        },
        work_users: {
          create: [
            {
              id: uuid(),
              date_created,
              date_modified: date_created,
              role: WorkRole.OWNER,
              user: { connect: { id: userId } },
            },
          ],
        },
      },
    });
    const version = await tx.workVersion.findUniqueOrThrow({ where: { id: workVersionId } });
    await tx.activity.create({
      data: {
        id: uuid(),
        date_created,
        date_modified: date_created,
        activity_type: ActivityType.NEW_WORK,
        activity_by: { connect: { id: userId } },
        work: { connect: { id: workId } },
        work_version: { connect: { id: workVersionId } },
      },
      select: { id: true },
    });
    return { work, version };
  });
}

export async function action(args: Route.ActionArgs) {
  const ctx = await withAPISecureContext(args);
  // USER and SERVICE hold work:create
  if (!ctx.authorized.handshake) requireScopes(ctx.user, [scopes.work.create]);

  // Capped at api.jobsApiLimits.payload.maxBytes.createWork (413), whatever the limit mode
  const body = await readLimitedJsonBody(args.request, {
    methods: ['POST'],
    group: 'createWork',
    config: ctx.$config,
    principal: ctx.authorized.handshake ? 'job' : 'user',
    enforce: true,
  });
  const {
    cdn,
    cdn_key: requestedKey,
    key,
    contains,
    ...metadata
  } = validate(CreateWorkPostBodySchema, body);
  // Attached lower-cased, so an upper-case copy of a UUID is the same key
  const cdn_key = requestedKey?.toLowerCase();
  // The key comes from the request: only one the caller could commit to, before its config is
  // read or a signed link to it is returned
  if (cdn && cdn_key) await assertCanAttachCdnKey(ctx, cdn, cdn_key);
  if (key) {
    const prisma = await getPrismaClient();
    const count = await prisma.work.count({ where: { key } });
    if (count !== 0) {
      throw httpError(400, `key is unavailable: ${key}`);
    }
  }
  let dto;
  const loadMystFromCdn = !!cdn && !!cdn_key && isMystCdnContentSource(contains);
  if (loadMystFromCdn) {
    dto = await works.create(ctx, cdn, cdn_key, key);
  } else {
    if (!ctx.user) throw error401();
    const work = await dbCreateManualWorkAndVersion(
      ctx.user.id,
      { ...metadata, title: metadata.title ?? 'Untitled', cdn, cdn_key },
      key,
      contains,
    );
    dto = works.formatWorkDTO(ctx, work.work, work.version);
  }
  return Response.json(dto, { status: 201 });
}
