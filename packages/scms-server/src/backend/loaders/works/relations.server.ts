import { uuidv7 as uuid } from 'uuidv7';
import { doi } from 'doi-utils';
import {
  canonicalWorkRelationTerm,
  isWorkRelationType,
  normalizeWorkRelationIdentifier,
  WORK_RELATION_TYPES,
  type WorkRelationEnd,
  type WorkRelationIdentifierType,
  type WorkRelationTerm,
} from '@curvenote/common';
import { buildWorkVersionNumberByIdMap } from '@curvenote/scms-core/server';
import type { Prisma } from '@curvenote/scms-db';
import { getPrismaClient } from '../../prisma.server.js';

/**
 * Reading and writing `WorkRelation` edges. These are database helpers only: callers check that the
 * user may link the works. An edge is stored once, in its forward direction (see `workRelations` in
 * `@curvenote/common`); `dbGetWorkRelations` reads it from either end. Either end can be a work we
 * don't host, named by an identifier, but at least one end is a hosted work.
 */

/**
 * One end of an edge: a hosted work, or an identifier for a work we don't host. Never both: a
 * hosted work's DOI is on the work (and its versions), not copied onto its edges.
 */
export type WorkRelationTarget =
  | { workId: string; identifier?: undefined }
  | { workId?: undefined; identifier: ExternalIdentifier };

export type ExternalIdentifier = { type: WorkRelationIdentifierType; value: string };

export type UpsertWorkRelationInput = {
  /** Any term in the vocabulary. An inverse (`hasReview`) is stored as its forward term with the
   * ends swapped, so callers can write the edge from whichever end they have. */
  type: WorkRelationTerm;
  from: WorkRelationTarget;
  to: WorkRelationTarget;
  /**
   * The version each end was at. Left out, a hosted end gets its latest finished version, which is
   * what someone linking the works is looking at. Null records no version.
   */
  fromWorkVersionId?: string | null;
  toWorkVersionId?: string | null;
  createdById: string;
};

const relationSelect = {
  id: true,
  date_created: true,
  date_modified: true,
  type: true,
  from_work_id: true,
  from_work_version_id: true,
  from_identifier: true,
  from_identifier_type: true,
  to_work_id: true,
  to_work_version_id: true,
  to_identifier: true,
  to_identifier_type: true,
  created_by_id: true,
} as const;

type Side = 'from' | 'to';

/** The client to query with: a transaction's, or the shared one. */
type Db = Prisma.TransactionClient;

/** The latest finished (non-draft) version of a work, or null if it has none. */
async function latestFinishedVersionId(workId: string, db: Db): Promise<string | null> {
  const version = await db.workVersion.findFirst({
    where: { work_id: workId, draft: false },
    orderBy: { date_created: 'desc' },
    select: { id: true },
  });
  return version?.id ?? null;
}

/** The identifier as it's stored and matched, or null if there's none or it isn't valid. */
function normalizedIdentifier(identifier: ExternalIdentifier | undefined) {
  if (!identifier) return null;
  const value = normalizeWorkRelationIdentifier(identifier.type, identifier.value);
  return value ? { type: identifier.type, value } : null;
}

type IdentifierColumns = Partial<Record<`${Side}_identifier` | `${Side}_identifier_type`, string>>;
type WorkColumns = Partial<Record<`${Side}_work_id`, string | null>>;

function identifierColumns(
  side: Side,
  identifier: ReturnType<typeof normalizedIdentifier>,
): IdentifierColumns {
  if (!identifier) return {};
  return { [`${side}_identifier_type`]: identifier.type, [`${side}_identifier`]: identifier.value };
}

/** The where clause matching one end as the unique indexes see it: the work, or the identifier. */
function endWhere(
  side: Side,
  end: WorkRelationTarget,
  identifier: ReturnType<typeof normalizedIdentifier>,
): WorkColumns & IdentifierColumns {
  if (end.workId) return { [`${side}_work_id`]: end.workId };
  return { [`${side}_work_id`]: null, ...identifierColumns(side, identifier) };
}

/**
 * An edge as it's stored: its forward term with the ends in order, and the where clause that finds
 * it through the unique indexes.
 * @throws if the term isn't in the vocabulary, an end has no work and no valid identifier (such as
 * a DOI that isn't one), neither end is hosted, or the edge points a work at itself
 */
function resolveWorkRelation(input: Omit<UpsertWorkRelationInput, 'createdById'>) {
  const canonical = canonicalWorkRelationTerm(input.type);
  if (!canonical) throw new Error(`${input.type} is not a work relation term`);
  const [from, to] = canonical.reversed ? [input.to, input.from] : [input.from, input.to];
  const [fromVersionInput, toVersionInput] = canonical.reversed
    ? [input.toWorkVersionId, input.fromWorkVersionId]
    : [input.fromWorkVersionId, input.toWorkVersionId];

  if (!from.workId && !to.workId) throw new Error('A relation needs a hosted work at one end');
  if (from.workId && from.workId === to.workId) throw new Error('A work cannot relate to itself');

  const fromIdentifier = from.workId ? null : normalizedIdentifier(from.identifier);
  const toIdentifier = to.workId ? null : normalizedIdentifier(to.identifier);
  for (const [end, identifier] of [
    [from, fromIdentifier],
    [to, toIdentifier],
  ] as const) {
    if (!end.workId && !identifier) {
      throw new Error('Each end of a relation needs a hosted work or a valid external identifier');
    }
  }
  const where = {
    type: canonical.type,
    ...endWhere('from', from, fromIdentifier),
    ...endWhere('to', to, toIdentifier),
  };
  return {
    type: canonical.type,
    from,
    to,
    fromIdentifier,
    toIdentifier,
    fromVersionInput,
    toVersionInput,
    where,
  };
}

/**
 * The stored edge matching this one, whichever of its terms it's given in, or null if there's none.
 * @throws as `dbUpsertWorkRelation` does, for an edge that couldn't be stored
 */
export async function dbFindWorkRelation(
  input: Pick<UpsertWorkRelationInput, 'type' | 'from' | 'to'>,
  db?: Db,
) {
  const { where } = resolveWorkRelation(input);
  const client = db ?? (await getPrismaClient());
  return client.workRelation.findFirst({ where, select: relationSelect });
}

/**
 * Create an edge, or return the one already there, so re-ingesting the same edge changes nothing.
 * Version pointers passed explicitly are written onto an existing edge; left out, an existing
 * edge keeps the versions it was made at.
 * @param db A transaction to write in. Outside one, two requests making the same edge at once both
 * get it back. Inside one, the second request fails along with its transaction, because Postgres
 * can't carry on after the unique index refuses a row.
 * @throws if the term isn't in the vocabulary, an end has no work and no valid identifier (such as
 * a DOI that isn't one), neither end is hosted, or the edge points a work at itself
 */
export async function dbUpsertWorkRelation(input: UpsertWorkRelationInput, db?: Db) {
  const { type, from, to, fromIdentifier, toIdentifier, fromVersionInput, toVersionInput, where } =
    resolveWorkRelation(input);
  const client = db ?? (await getPrismaClient());
  const now = new Date().toISOString();

  const existing = await client.workRelation.findFirst({ where, select: relationSelect });
  if (existing) {
    const updates = {
      ...(fromVersionInput !== undefined ? { from_work_version_id: fromVersionInput } : {}),
      ...(toVersionInput !== undefined ? { to_work_version_id: toVersionInput } : {}),
    };
    if (Object.keys(updates).length === 0) return existing;
    return client.workRelation.update({
      where: { id: existing.id },
      data: { ...updates, date_modified: now },
      select: relationSelect,
    });
  }

  const versionOf = async (end: WorkRelationTarget, explicit: string | null | undefined) =>
    explicit !== undefined
      ? explicit
      : end.workId
        ? latestFinishedVersionId(end.workId, client)
        : null;

  try {
    return await client.workRelation.create({
      data: {
        id: uuid(),
        date_created: now,
        date_modified: now,
        type,
        from_work_id: from.workId ?? null,
        from_work_version_id: await versionOf(from, fromVersionInput),
        ...identifierColumns('from', fromIdentifier),
        to_work_id: to.workId ?? null,
        to_work_version_id: await versionOf(to, toVersionInput),
        ...identifierColumns('to', toIdentifier),
        created_by_id: input.createdById,
      },
      select: relationSelect,
    });
  } catch (error) {
    // Two requests made the same edge at once: the unique index let one through. Return it.
    if (db || (error as { code?: string } | null)?.code !== 'P2002') throw error;
    const winner = await client.workRelation.findFirst({ where, select: relationSelect });
    if (!winner) throw error;
    return winner;
  }
}

/**
 * Remove an edge. With `workId`, only an edge with that work at one end is removed, so a caller
 * that checked access to one work can't remove an edge between two others.
 * @returns Whether an edge was removed
 */
export async function dbDeleteWorkRelation(id: string, workId?: string) {
  const prisma = await getPrismaClient();
  const { count } = await prisma.workRelation.deleteMany({
    where: {
      id,
      ...(workId ? { OR: [{ from_work_id: workId }, { to_work_id: workId }] } : {}),
    },
  });
  return count > 0;
}

const relatedWorkSelect = {
  id: true,
  doi: true,
  versions: {
    select: { id: true, date_created: true, draft: true, title: true },
    orderBy: { date_created: 'desc' as const },
  },
} as const;

/** One edge as read from one of its ends. */
export type WorkRelationView = {
  id: string;
  type: string;
  date_created: string;
  /** Which end the work being viewed is at. */
  end: WorkRelationEnd;
  /** The viewed work's version recorded on the edge. */
  workVersionId: string | null;
  /** The work at the other end. */
  other: {
    /** Null when the other end is an external identifier we don't host. */
    workId: string | null;
    /** The title of the version recorded on the edge, or of the latest finished version. */
    title: string | null;
    identifier: string | null;
    identifierType: string | null;
    /** The other work's version recorded on the edge, numbered as on its page (v1, v2, …). */
    versionNumber: number | null;
    /** The other work's latest finished version number, to say whether the edge was made at it. */
    latestVersionNumber: number | null;
  };
  /** Who made the edge, by name only: this goes to the browser. */
  created_by: { display_name: string | null };
};

type RelatedWork = {
  id: string;
  doi: string | null;
  versions: { id: string; date_created: string; draft: boolean; title: string }[];
};

function describeOther(
  work: RelatedWork | null,
  versionId: string | null,
  identifier: string | null,
  identifierType: string | null,
): WorkRelationView['other'] {
  if (!work) {
    return {
      workId: null,
      title: null,
      identifier,
      identifierType,
      versionNumber: null,
      latestVersionNumber: null,
    };
  }
  // Numbered as on the work's page, where drafts count; "now vN" is its latest finished version.
  const numbers = buildWorkVersionNumberByIdMap(work.versions);
  const latestFinished = work.versions.find((v) => !v.draft) ?? work.versions[0];
  // The version on the edge is the one that was linked, and may be the only one a viewer can see.
  const atEdge = versionId ? work.versions.find((v) => v.id === versionId) : undefined;
  return {
    workId: work.id,
    title: (atEdge ?? latestFinished)?.title ?? null,
    identifier: work.doi,
    identifierType: work.doi ? 'doi' : null,
    versionNumber: versionId ? (numbers[versionId] ?? null) : null,
    latestVersionNumber: latestFinished ? (numbers[latestFinished.id] ?? null) : null,
  };
}

/**
 * Every edge with this work at either end, read from this work's side: an `isReviewOf` edge from
 * a review reads "Reviews …" on the review and "Reviewed by …" on what it reviews. Newest first.
 */
export async function dbGetWorkRelations(workId: string): Promise<WorkRelationView[]> {
  const prisma = await getPrismaClient();
  const rows = await prisma.workRelation.findMany({
    where: { OR: [{ from_work_id: workId }, { to_work_id: workId }] },
    orderBy: { date_created: 'desc' },
    select: {
      ...relationSelect,
      from_work: { select: relatedWorkSelect },
      to_work: { select: relatedWorkSelect },
      created_by: { select: { display_name: true } },
    },
  });
  return rows.map((row) => {
    const end: WorkRelationEnd = row.from_work_id === workId ? 'from' : 'to';
    const other =
      end === 'from'
        ? describeOther(
            row.to_work,
            row.to_work_version_id,
            row.to_identifier,
            row.to_identifier_type,
          )
        : describeOther(
            row.from_work,
            row.from_work_version_id,
            row.from_identifier,
            row.from_identifier_type,
          );
    return {
      id: row.id,
      type: row.type,
      date_created: row.date_created,
      end,
      workVersionId: end === 'from' ? row.from_work_version_id : row.to_work_version_id,
      other,
      created_by: row.created_by,
    };
  });
}

/** An edge as it reads from an identifier at one of its ends, and what's at the other end. */
export type IdentifierRelationView = {
  id: string;
  /** The stored, forward term. */
  type: string;
  /** The term as it reads from the identifier: `hasReview` for a review of it. */
  term: string;
  /** Which end of the edge the identifier is at. */
  end: WorkRelationEnd;
  other: { workId: string; workVersionId: string | null } | { identifier: ExternalIdentifier };
};

/**
 * The hosted works with this DOI, on the work or on any of its versions.
 *
 * Matches by equality so the `Work.doi` and `WorkVersion.doi` btrees are used, as the DOI resolver
 * does. A work's DOI is stored as it was registered, so this looks for the DOI as written (case
 * kept) and in lowercase; a stored DOI in some other case isn't found.
 * @param asWritten The DOI as the caller had it, in any form `normalizeWorkRelationIdentifier` takes
 * @returns their ids, or none for an identifier that isn't a valid DOI
 */
export async function dbFindWorkIdsByDoi(asWritten: string): Promise<string[]> {
  const value = normalizeWorkRelationIdentifier('doi', asWritten);
  if (!value) return [];
  const caseKept = doi.normalize(asWritten.trim().replace(/^doi:\s*/i, ''));
  const forms = [...new Set([value, ...(caseKept ? [caseKept] : [])])];
  const prisma = await getPrismaClient();
  const works = await prisma.work.findMany({
    where: {
      OR: [{ doi: { in: forms } }, { versions: { some: { doi: { in: forms } } } }],
    },
    select: { id: true },
  });
  return works.map((work) => work.id);
}

/**
 * The edges at an identifier, read from its end: ones that name it as an external end, and ones
 * at the hosted works that have it (`hostedWorkIds`, from `dbFindWorkIdsByDoi`; the caller passes
 * only those the viewer can see). A database helper only: the caller decides which of the other
 * ends the viewer can see.
 */
export async function dbGetRelationsOfIdentifier(
  identifier: ExternalIdentifier,
  hostedWorkIds: string[] = [],
): Promise<IdentifierRelationView[]> {
  const value = normalizedIdentifier(identifier);
  if (!value && hostedWorkIds.length === 0) return [];
  const hosted = new Set(hostedWorkIds);
  const prisma = await getPrismaClient();
  const edges = await prisma.workRelation.findMany({
    where: {
      OR: [
        ...(value
          ? (['from', 'to'] as const).map((side) => ({
              [`${side}_work_id`]: null,
              ...identifierColumns(side, value),
            }))
          : []),
        ...(hosted.size
          ? [{ from_work_id: { in: [...hosted] } }, { to_work_id: { in: [...hosted] } }]
          : []),
      ],
    },
    orderBy: { date_created: 'asc' },
    select: relationSelect,
  });

  const atFrom = (edge: (typeof edges)[number]) =>
    edge.from_work_id
      ? hosted.has(edge.from_work_id)
      : edge.from_identifier_type === value?.type && edge.from_identifier === value?.value;
  return edges.map((edge) => {
    const end: WorkRelationEnd = atFrom(edge) ? 'from' : 'to';
    const other: Side = end === 'from' ? 'to' : 'from';
    const otherWorkId = edge[`${other}_work_id`];
    const definition = isWorkRelationType(edge.type) ? WORK_RELATION_TYPES[edge.type] : undefined;
    return {
      id: edge.id,
      type: edge.type,
      term: end === 'from' ? edge.type : (definition?.inverse ?? edge.type),
      end,
      other: otherWorkId
        ? { workId: otherWorkId, workVersionId: edge[`${other}_work_version_id`] }
        : {
            identifier: {
              type: edge[`${other}_identifier_type`] as WorkRelationIdentifierType,
              value: edge[`${other}_identifier`]!,
            },
          },
    };
  });
}
