import {
  canonicalWorkRelationTerm,
  workRelationLabel,
  type ExternalWorkDTO,
  type WorkRelationIdentifierType,
} from '@curvenote/common';
import { makePaginationLinks } from '@curvenote/scms-core';
import { links as linkMetadata, works, type Context, type sites } from '@curvenote/scms-server';

type PublicWorkRow = works.PublicWorkRow;

/** A work as the site works listing formats it. */
type ModifiedSiteWorkDTO = sites.works.ModifiedSiteWorkDTO;

/** How a related work or identifier relates to the DOI asked about, read from the DOI. */
export type RelationSummaryDTO = {
  /** The Crossref term from the DOI's end: `hasReview` for a review of it. */
  type: string;
  /** The same in words: "Reviewed by". */
  label: string;
};

/**
 * One thing related to the DOI: a work published on a public site, as that site's listing DTO, or
 * something not hosted here, known only by its identifier (the preprint a review reviews).
 */
export type RelatedItemDTO = {
  /** Usually one; more when it relates to the DOI in more than one way. */
  relations: RelationSummaryDTO[];
} & (
  | { work: ModifiedSiteWorkDTO }
  | {
      identifier: { type: WorkRelationIdentifierType; value: string };
      /** What doi.org says about it, shaped like `work`; null when there is nothing to show. */
      external: ExternalWorkDTO | null;
      links: { doi?: string };
    }
);

export type RelationsDTO = {
  /** The DOI as it was matched: normalized, and without a dropped version suffix. */
  doi: string;
  /** The DOI's own work, when it is published on a public site (a review, asked about by its DOI). */
  work?: ModifiedSiteWorkDTO;
  /**
   * What doi.org says about the DOI, when we don't host it (a preprint, asked about by its DOI);
   * null when it has no record. Never set alongside `work`.
   */
  external?: ExternalWorkDTO | null;
  items: RelatedItemDTO[];
  /** Every item, across all pages. */
  total: number;
  links: { self: string; doi: string; prev?: string; next?: string };
};

function summary(term: string, end: 'from' | 'to', type: string): RelationSummaryDTO {
  return { type: term, label: workRelationLabel(type, end) };
}

/**
 * Everything related to a DOI that anyone can see, across all public sites: the works at the other
 * end of an edge with the DOI, each as the listing DTO of the site it is published on, and the
 * identifiers at the other end of edges that aren't hosted.
 *
 * The DOI's end can be an identifier on an edge (a preprint we don't host) or a hosted work with
 * that DOI (a review, asked about by its own DOI). A work, at either end, counts only when it is
 * published on a public site, so the answer is the same for every caller and can be cached. Items
 * are related works, oldest publication first, then identifiers in the order their edges were made.
 *
 * @param doi The DOI, normalized (`normalizeWorkRelationIdentifier`)
 * @param type Only edges with this term, forward or inverse (`hasReview` or `isReviewOf`)
 * @param asWritten The DOI as it was asked for, to find a hosted work whose DOI keeps its case
 */
export async function loadRelations(
  ctx: Context,
  doi: string,
  opts: { type?: string; page: number; limit: number; asWritten?: string },
): Promise<RelationsDTO> {
  const hosted = await works.dbFindWorkIdsByDoi(opts.asWritten ?? doi);
  const hostedRows = await works.dbLatestPublicRowsForWorks(hosted);
  const wanted = opts.type ? canonicalWorkRelationTerm(opts.type) : undefined;
  const allRelations = await works.dbGetRelationsOfIdentifier({ type: 'doi', value: doi }, [
    ...hostedRows.keys(),
  ]);
  const relations = allRelations.filter((relation) => !wanted || relation.type === wanted.type);

  const relatedRows = await works.dbLatestPublicRowsForWorks(
    allRelations.flatMap(({ other }) => ('workId' in other ? [other.workId] : [])),
  );

  // One entry per thing at the other end, with every edge that reaches it.
  type Entry = { relations: RelationSummaryDTO[] } & (
    { workRow: PublicWorkRow } | { identifier: { type: WorkRelationIdentifierType; value: string } }
  );
  const entries = new Map<string, Entry>();
  for (const { other, term, end, type } of relations) {
    const key =
      'workId' in other
        ? `work:${other.workId}`
        : `${other.identifier.type}:${other.identifier.value}`;
    let entry = entries.get(key);
    if (!entry) {
      if ('workId' in other) {
        const workRow = relatedRows.get(other.workId);
        if (!workRow) continue;
        entry = { relations: [], workRow };
      } else {
        entry = { relations: [], identifier: other.identifier };
      }
      entries.set(key, entry);
    }
    entry.relations.push(summary(term, end, type));
  }

  // Works by publication date, then identifiers; the sort is stable, so ties keep edge order.
  const published = (entry: Entry) =>
    'workRow' in entry ? (entry.workRow.row.submission.date_published ?? '') : null;
  const ordered = [...entries.values()].sort((a, b) => {
    const [da, db] = [published(a), published(b)];
    if (da === null || db === null) return (da === null ? 1 : 0) - (db === null ? 1 : 0);
    return da.localeCompare(db);
  });
  const page = ordered.slice(opts.page * opts.limit, (opts.page + 1) * opts.limit);

  const ownRow = hostedRows.values().next().value as PublicWorkRow | undefined;
  const format = await works.publicWorkFormatter(ctx, [
    ...(ownRow ? [ownRow] : []),
    ...page.flatMap((entry) => ('workRow' in entry ? [entry.workRow] : [])),
  ]);
  // One read for the page's identifiers and, when we don't host it, the DOI asked about. The
  // DOI's own record is fetched only when it sits on an edge the response shows: a lookup for a
  // DOI nothing relates to must not mint a cache row or a doi.org request for whatever string the
  // caller chose, and an edge only to works no one may see must not reveal the DOI is in the
  // graph. A type filter hides edges from `items` but not the DOI itself, so this reads the
  // unfiltered set.
  const onVisibleEdge = allRelations.some(
    ({ other }) => 'identifier' in other || relatedRows.has(other.workId),
  );
  const externalOf = await linkMetadata.externalWorksFor(
    [
      ...(ownRow || !onVisibleEdge ? [] : [{ type: 'doi' as const, value: doi }]),
      ...page.flatMap((entry) => ('identifier' in entry ? [entry.identifier] : [])),
    ],
    { budgetMs: linkMetadata.EXTERNAL_WORK_BUDGET_MS },
  );
  const items = page.flatMap((entry): RelatedItemDTO[] => {
    if ('identifier' in entry) {
      const { identifier } = entry;
      return [
        {
          relations: entry.relations,
          identifier,
          external: externalOf(identifier),
          links: identifier.type === 'doi' ? { doi: `https://doi.org/${identifier.value}` } : {},
        },
      ];
    }
    const work = format(entry.workRow);
    return work ? [{ relations: entry.relations, work }] : [];
  });
  const work = ownRow ? format(ownRow) : undefined;

  const self = new URL(ctx.asApiUrl('/relations'));
  self.searchParams.set('doi', doi);
  if (opts.type) self.searchParams.set('type', opts.type);
  const links = makePaginationLinks(
    { self: self.toString(), doi: `https://doi.org/${doi}` },
    ordered.length,
    { page: opts.page, limit: opts.limit },
  );

  const own = work ? { work } : { external: externalOf({ type: 'doi', value: doi }) };
  return { doi, ...own, items, total: ordered.length, links };
}
