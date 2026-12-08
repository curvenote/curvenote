import type { ExternalWorkDTO, WorkRelationIdentifierType } from '@curvenote/common';
import { makePaginationLinks } from '@curvenote/scms-core';
import { links as linkMetadata, works, type Context, type sites } from '@curvenote/scms-server';

/** A work as the site works listing formats it. */
type ModifiedSiteWorkDTO = sites.works.ModifiedSiteWorkDTO;

/** One subject of the relation: a hosted work, or something not hosted, known by its identifier. */
export type RelationSubjectDTO = (
  | { work: ModifiedSiteWorkDTO }
  | {
      identifier: { type: WorkRelationIdentifierType; value: string };
      /**
       * What doi.org says about it, shaped like `work`; null when it has no record of the DOI, the
       * fetch failed (it is tried again), or the identifier isn't a DOI.
       */
      external: ExternalWorkDTO | null;
    }
) & {
  /** How many matching objects it has (distinct objects, not edges). */
  count: number;
  /**
   * The newest publication date of the subject or any matching object (hosted ends only), which the
   * sort uses: a preprint with three reviews has its newest review's date.
   */
  latest: string | null;
  links: {
    /** Its `/v1/relations?doi=…`, when it has a DOI. */
    relations?: string;
    doi?: string;
  };
};

export type RelationSubjectsDTO = {
  items: RelationSubjectDTO[];
  /** Every subject, across all pages. */
  total: number;
  links: { self: string; prev?: string; next?: string };
};

export type LoadRelationSubjectsOptions = works.RelationSubjectsQuery;

const DEFAULT_SORT: works.RelationSubjectsSort = 'latest_desc';

function doiLinks(ctx: Context, doi: string | undefined) {
  if (!doi) return {};
  const relations = new URL(ctx.asApiUrl('/relations'));
  relations.searchParams.set('doi', doi);
  return { relations: relations.toString(), doi: `https://doi.org/${doi}` };
}

/**
 * The subjects of a relation that anyone can see, across all public sites: for `hasReview`, every
 * preprint that has a review; for `isReviewOf`, every review. Each is a work, formatted for the site
 * it is published on (`subjectSite`, when given), or an identifier.
 */
export async function loadRelationSubjects(
  ctx: Context,
  opts: LoadRelationSubjectsOptions,
): Promise<RelationSubjectsDTO> {
  const listed = await works.dbListRelationSubjects(opts);
  // The route checks the term; a term outside the vocabulary lists nothing.
  const { items: rows, total } = listed ?? { items: [], total: 0 };

  const workIds = rows.flatMap((row) => ('workId' in row ? [row.workId] : []));
  const publicRows = await works.dbLatestPublicRowsForWorks(workIds, {
    siteName: opts.subjectSite,
  });
  const format = await works.publicWorkFormatter(ctx, [...publicRows.values()]);
  const externalOf = await linkMetadata.externalWorksFor(
    rows.flatMap((row) => ('identifier' in row ? [row.identifier] : [])),
    { budgetMs: linkMetadata.EXTERNAL_WORK_BUDGET_MS },
  );

  const items = rows.flatMap((row): RelationSubjectDTO[] => {
    const { count, latest } = row;
    if ('identifier' in row) {
      const { identifier } = row;
      return [
        {
          identifier,
          external: externalOf(identifier),
          count,
          latest,
          links: identifier.type === 'doi' ? doiLinks(ctx, identifier.value) : {},
        },
      ];
    }
    const publicRow = publicRows.get(row.workId);
    const work = publicRow ? format(publicRow) : undefined;
    // Unpublished between the two queries.
    if (!work) return [];
    return [{ work, count, latest, links: doiLinks(ctx, work.doi) }];
  });

  const self = new URL(ctx.asApiUrl('/relations/subjects'));
  self.searchParams.set('relation', opts.relation);
  if (opts.objectSite) self.searchParams.set('object_site', opts.objectSite);
  if (opts.subjectSite) self.searchParams.set('subject_site', opts.subjectSite);
  // Only a non-default sort, so default listings keep clean, cache-friendly URLs.
  if (opts.sort !== DEFAULT_SORT) self.searchParams.set('sort', opts.sort);
  const links = makePaginationLinks({ self: self.toString() }, total, {
    page: opts.page,
    limit: opts.limit,
  });

  return { items, total, links };
}
