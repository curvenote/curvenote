import {
  canonicalWorkRelationTerm,
  normalizeWorkRelationIdentifier,
  WORK_RELATION_IDENTIFIER_TYPES,
  type WorkRelationTerm,
} from '@curvenote/common';
import { httpError } from '@curvenote/scms-core/server';
import { WorkRole } from '@curvenote/scms-db';
import type { Prisma } from '@curvenote/scms-db';
import { z } from 'zod';
import { getPrismaClient } from '../prisma.server.js';
import { readBytes } from '../limits/payload.server.js';
import { payloadLimits } from '../limits/config.js';
import { getConfig } from '../../app-config.server.js';
import {
  dbFindWorkRelation,
  dbUpsertWorkRelation,
  type WorkRelationTarget,
} from '../loaders/works/relations.server.js';
import { linkMetadataKey, queueLinkMetadata } from '../loaders/links/metadata.server.js';
import { authorizeEtlSite, verifyEtlBearerUserId, type EtlAuth } from './auth.server.js';
import { registerWorkInTx } from './register-work.server.js';

/**
 * `POST /v1/etl/register-works`: register a set of works on a site, and the edges between them and
 * to works we don't host, in one transaction.
 *
 * A work is known by its `key`, so a work without a DOI can be registered and found again. A work
 * gets a new version only when its `content_hash` differs from its latest version's, so sending
 * the same call twice changes nothing. Edges that already exist are left as they are.
 *
 * Every call, a dry run included, also queues the DOIs at the ends of its edges for the link
 * metadata cache (titles and authors from doi.org), skipping those already cached. A harvest that
 * sends its whole manifest each run, as a dry run first, so fills the cache for edges it ingested
 * before the cache existed. That writes no works or edges: a dry run still changes nothing of the
 * site's.
 */

/**
 * `Work.key`. A digit may come first, because the Curvenote CLI's keys are myst project ids,
 * usually UUIDs (`01a03353-eef8-…`). `POST /v1/works` checks keys more loosely for now.
 */
const WORK_KEY = /^[a-zA-Z0-9][a-zA-Z0-9_-]{7,127}$/;

const jsonObject = z.record(z.string(), z.unknown());

const workSchema = z.object({
  /** Names the work in this call's relations. */
  ref: z.string().trim().min(1).max(128),
  key: z
    .string()
    .regex(
      WORK_KEY,
      'key must be 8 to 128 letters, digits, - or _, starting with a letter or digit',
    ),
  doi: z.string().trim().min(1).optional(),
  kind: z.string().trim().min(1),
  collection: z.string().trim().min(1),
  /** Changes whenever the content does; the client decides how it's computed. */
  content_hash: z.string().trim().min(1).max(256),
  contains: z.array(z.string().min(1)).optional(),
  /** Needed for a work that is created or updated, unless this is a dry run. */
  cdn: z.url().optional(),
  cdn_key: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1).max(500),
  description: z.string().optional(),
  authors: z.array(z.string()).optional(),
  author_details: z.array(jsonObject).optional(),
  date: z.string().optional(),
  myst_metadata: jsonObject.optional(),
  work_metadata: jsonObject.optional(),
  submission_metadata: jsonObject.optional(),
});

const endSchema = z.union([
  z.object({ ref: z.string().trim().min(1) }).strict(),
  z
    .object({
      identifier: z.object({
        type: z.enum(WORK_RELATION_IDENTIFIER_TYPES),
        value: z.string().trim().min(1),
      }),
    })
    .strict(),
]);

const relationSchema = z.object({
  type: z.custom<WorkRelationTerm>(
    (term) => typeof term === 'string' && canonicalWorkRelationTerm(term) !== null,
    'type is not a work relation term',
  ),
  from: endSchema,
  to: endSchema,
});

export const EtlRegisterWorksBodySchema = z.object({
  site: z.string().trim().min(1),
  dry_run: z.boolean().optional(),
  works: z.array(workSchema).min(1).max(100),
  relations: z.array(relationSchema).max(500).optional(),
});

export type EtlRegisterWorksBody = z.infer<typeof EtlRegisterWorksBodySchema>;
type WorkInput = EtlRegisterWorksBody['works'][number];
type Relation = NonNullable<EtlRegisterWorksBody['relations']>[number];
type RelationEnd = z.infer<typeof endSchema>;

export type EtlRegisterWorkStatus = 'created' | 'updated' | 'unchanged';
export type EtlRegisterRelationStatus = 'created' | 'unchanged';

export type EtlRegisterWorksResult = {
  dry_run: boolean;
  works: {
    ref: string;
    key: string;
    status: EtlRegisterWorkStatus;
    /** Null in a dry run for a work that would be created. */
    work_id: string | null;
    work_version_id: string | null;
  }[];
  relations: {
    type: string;
    /** The ref, or `<type>:<identifier>` for an end we don't host. */
    from: string;
    to: string;
    status: EtlRegisterRelationStatus;
  }[];
};

/**
 * Checks a parsed body for what its schema can't: refs and keys are unique, relations name refs in
 * the call, every edge has a work in the call at one end and doesn't point a work at itself, and
 * DOIs are DOIs.
 * @returns The problems found, empty when there are none
 */
export function findRegisterWorksProblems(body: EtlRegisterWorksBody): string[] {
  const problems: string[] = [];
  const refs = new Set<string>();
  const keys = new Set<string>();
  for (const work of body.works) {
    if (refs.has(work.ref)) problems.push(`ref ${work.ref} is used for more than one work`);
    if (keys.has(work.key)) problems.push(`key ${work.key} is used for more than one work`);
    refs.add(work.ref);
    keys.add(work.key);
    if (work.doi && !normalizeWorkRelationIdentifier('doi', work.doi)) {
      problems.push(`work ${work.ref}: ${work.doi} is not a DOI`);
    }
  }
  (body.relations ?? []).forEach((relation, index) => {
    const label = `relation ${index} (${relation.type})`;
    const ends = [relation.from, relation.to];
    for (const end of ends) {
      if ('ref' in end && !refs.has(end.ref)) {
        problems.push(`${label}: no work in this call has ref ${end.ref}`);
      }
      if ('identifier' in end) {
        const { type, value } = end.identifier;
        if (!normalizeWorkRelationIdentifier(type, value)) {
          problems.push(`${label}: ${value} is not a valid ${type}`);
        }
      }
    }
    if (!ends.some((end) => 'ref' in end)) {
      problems.push(`${label}: one end must be a work in this call`);
    }
    if ('ref' in relation.from && 'ref' in relation.to && relation.from.ref === relation.to.ref) {
      problems.push(`${label}: a work cannot relate to itself`);
    }
  });
  return problems;
}

/** Whether a work needs a new version: none yet, or content that differs from its latest. */
export function resolveRegisterWorkStatus(
  existing: { contentHash: string | null } | undefined,
  contentHash: string,
): EtlRegisterWorkStatus {
  if (!existing) return 'created';
  return existing.contentHash === contentHash ? 'unchanged' : 'updated';
}

/** The content hash a version was registered with, under `etl.content_hash` in its metadata. */
function contentHashOf(metadata: Prisma.JsonValue | null): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const etl = (metadata as Record<string, unknown>).etl;
  if (!etl || typeof etl !== 'object' || Array.isArray(etl)) return null;
  const hash = (etl as Record<string, unknown>).content_hash;
  return typeof hash === 'string' ? hash : null;
}

function describeEnd(end: RelationEnd): string {
  return 'ref' in end ? end.ref : `${end.identifier.type}:${end.identifier.value}`;
}

type ExistingWork = { workId: string; workVersionId: string | null; contentHash: string | null };

/**
 * The works this call names by key, as they are now.
 * @throws 403 when a key belongs to a work the token's user doesn't own
 */
async function findExistingWorks(
  db: Prisma.TransactionClient,
  auth: EtlAuth,
  keys: string[],
): Promise<Map<string, ExistingWork>> {
  const works = await db.work.findMany({
    where: { key: { in: keys } },
    select: {
      id: true,
      key: true,
      work_users: { where: { user_id: auth.userId, role: WorkRole.OWNER }, select: { id: true } },
      versions: {
        orderBy: { date_created: 'desc' },
        take: 1,
        select: { id: true, metadata: true },
      },
    },
  });
  const existing = new Map<string, ExistingWork>();
  for (const work of works) {
    if (work.work_users.length === 0) {
      throw httpError(403, `key ${work.key} belongs to a work this user does not own`);
    }
    const latest = work.versions[0];
    existing.set(work.key!, {
      workId: work.id,
      workVersionId: latest?.id ?? null,
      contentHash: contentHashOf(latest?.metadata ?? null),
    });
  }
  return existing;
}

/** @throws 400 naming any kind or collection the site doesn't have */
async function checkSiteConfiguration(
  db: Prisma.TransactionClient,
  siteId: string,
  works: WorkInput[],
) {
  const kindNames = [...new Set(works.map((work) => work.kind))];
  const collectionNames = [...new Set(works.map((work) => work.collection))];
  const [kinds, collections] = await Promise.all([
    db.submissionKind.findMany({
      where: { site_id: siteId, name: { in: kindNames } },
      select: { name: true },
    }),
    db.collection.findMany({
      where: { site_id: siteId, name: { in: collectionNames } },
      select: { name: true },
    }),
  ]);
  const missing = [
    ...kindNames
      .filter((name) => !kinds.some((kind) => kind.name === name))
      .map((name) => `kind ${name}`),
    ...collectionNames
      .filter((name) => !collections.some((collection) => collection.name === name))
      .map((name) => `collection ${name}`),
  ];
  if (missing.length > 0) {
    throw httpError(400, `The site has no ${missing.join(', ')}`);
  }
}

/** Builds the result: what each work and edge is, or would be, without writing anything. */
async function planRegisterWorks(
  db: Prisma.TransactionClient,
  auth: EtlAuth,
  body: EtlRegisterWorksBody,
) {
  const existing = await findExistingWorks(
    db,
    auth,
    body.works.map((work) => work.key),
  );
  const works = body.works.map((work) => {
    const found = existing.get(work.key);
    return { work, found, status: resolveRegisterWorkStatus(found, work.content_hash) };
  });
  const byRef = new Map(works.map((entry) => [entry.work.ref, entry]));
  const target = (end: RelationEnd): WorkRelationTarget | null => {
    if ('identifier' in end) return { identifier: end.identifier };
    const workId = byRef.get(end.ref)?.found?.workId;
    return workId ? { workId } : null;
  };
  // One at a time: inside a transaction, queries share its one connection.
  const relations: { relation: Relation; status: EtlRegisterRelationStatus }[] = [];
  for (const relation of body.relations ?? []) {
    const from = target(relation.from);
    const to = target(relation.to);
    // An edge to a work that doesn't exist yet can't exist yet either.
    const stored =
      from && to ? await dbFindWorkRelation({ type: relation.type, from, to }, db) : null;
    relations.push({ relation, status: stored ? 'unchanged' : 'created' });
  }
  return { works, relations };
}

/**
 * Queues the DOIs at the ends of the call's edges for the link metadata cache. Never fails the
 * call: the cache is filled in again the next time something asks for these DOIs.
 */
async function queueRelationDois(body: EtlRegisterWorksBody, auth: EtlAuth) {
  const keys = (body.relations ?? []).flatMap((relation) =>
    [relation.from, relation.to].flatMap((end) => {
      const key =
        'identifier' in end ? linkMetadataKey(end.identifier.type, end.identifier.value) : null;
      return key ? [key] : [];
    }),
  );
  if (keys.length === 0) return;
  try {
    await queueLinkMetadata(keys, { invokedById: auth.userId });
  } catch (error) {
    console.error('[register-works] could not queue link metadata', { keys: keys.length, error });
  }
}

export async function etlRegisterWorks(
  request: Request,
  body: EtlRegisterWorksBody,
): Promise<EtlRegisterWorksResult> {
  const problems = findRegisterWorksProblems(body);
  if (problems.length > 0) throw httpError(400, problems.join('; '));

  const { auth, site } = await authorizeEtlSite(request, body.site);
  const prisma = await getPrismaClient();
  await checkSiteConfiguration(prisma, site.id, body.works);

  if (body.dry_run) {
    const plan = await planRegisterWorks(prisma, auth, body);
    await queueRelationDois(body, auth);
    return {
      dry_run: true,
      works: plan.works.map(({ work, found, status }) => ({
        ref: work.ref,
        key: work.key,
        status,
        work_id: found?.workId ?? null,
        work_version_id: found?.workVersionId ?? null,
      })),
      relations: plan.relations.map(({ relation, status }) => ({
        type: relation.type,
        from: describeEnd(relation.from),
        to: describeEnd(relation.to),
        status,
      })),
    };
  }

  const result = await prisma.$transaction(
    async (tx) => {
      const plan = await planRegisterWorks(tx, auth, body);
      const missingContent = plan.works.filter(
        ({ work, status }) => status !== 'unchanged' && (!work.cdn || !work.cdn_key),
      );
      if (missingContent.length > 0) {
        const refs = missingContent.map(({ work }) => work.ref).join(', ');
        throw httpError(400, `cdn and cdn_key are needed for new or changed works: ${refs}`);
      }

      const written = new Map<string, { workId: string; workVersionId: string | null }>();
      const works: EtlRegisterWorksResult['works'] = [];
      for (const { work, found, status } of plan.works) {
        let ids = found
          ? { workId: found.workId, workVersionId: found.workVersionId }
          : { workId: '', workVersionId: null as string | null };
        if (status !== 'unchanged') {
          const registered = await registerWorkInTx(tx, {
            auth,
            siteId: site.id,
            collectionName: work.collection,
            kindName: work.kind,
            existingWorkId: found?.workId,
            input: {
              site: site.name,
              key: work.key,
              doi: work.doi,
              cdn: work.cdn!,
              cdn_key: work.cdn_key!,
              contains: work.contains,
              title: work.title,
              description: work.description,
              authors: work.authors,
              author_details: work.author_details,
              date: work.date,
              myst_metadata: work.myst_metadata,
              work_metadata: {
                ...work.work_metadata,
                etl: { ...(work.work_metadata?.etl as object), content_hash: work.content_hash },
              },
              submission_metadata: work.submission_metadata,
            },
          });
          ids = { workId: registered.workId, workVersionId: registered.workVersionId };
        }
        written.set(work.ref, ids);
        works.push({
          ref: work.ref,
          key: work.key,
          status,
          work_id: ids.workId,
          work_version_id: ids.workVersionId,
        });
      }

      const target = (end: RelationEnd): WorkRelationTarget =>
        'ref' in end ? { workId: written.get(end.ref)!.workId } : { identifier: end.identifier };
      const versionOf = (end: RelationEnd) =>
        'ref' in end ? written.get(end.ref)!.workVersionId : undefined;
      const relations: EtlRegisterWorksResult['relations'] = [];
      for (const { relation, status } of plan.relations) {
        // An edge that's already there keeps the versions it was made at.
        if (status === 'created') {
          await dbUpsertWorkRelation(
            {
              type: relation.type,
              from: target(relation.from),
              to: target(relation.to),
              fromWorkVersionId: versionOf(relation.from),
              toWorkVersionId: versionOf(relation.to),
              createdById: auth.userId,
            },
            tx,
          );
        }
        relations.push({
          type: relation.type,
          from: describeEnd(relation.from),
          to: describeEnd(relation.to),
          status,
        });
      }
      return { dry_run: false, works, relations };
    },
    { timeout: 60_000 },
  );
  // After the commit: a side effect, never part of the transaction
  await queueRelationDois(body, auth);
  return result;
}

export async function etlRegisterWorksFromRequest(request: Request): Promise<Response> {
  if (request.method !== 'POST') throw httpError(405, 'Method Not Allowed');
  // Check the token before reading the body.
  await verifyEtlBearerUserId(request);

  let raw: unknown;
  try {
    const read = await readBytes(request, payloadLimits(await getConfig()).maxBytes.jsonBody);
    if (read === 'too_large') throw httpError(413, 'payload too large');
    raw = JSON.parse(new TextDecoder().decode(read.bytes));
  } catch (err) {
    if (err instanceof Response) throw err;
    throw httpError(400, 'Invalid JSON body');
  }
  const parsed = EtlRegisterWorksBodySchema.safeParse(raw);
  if (!parsed.success) throw httpError(400, z.prettifyError(parsed.error));

  const result = await etlRegisterWorks(request, parsed.data);
  return Response.json(result, { status: 200 });
}
