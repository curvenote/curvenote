import type { TagDTO } from '@curvenote/common';
import { coerceToObject, resolveSiteWorkDoi } from '@curvenote/scms-core';
import { doi as doiUtils } from 'doi-utils';
import { getConfiguredWorkflow, type SiteContext } from '@curvenote/scms-server';
import type { IndexListingRow } from './db.server.js';
import type { SubmissionsIndexItem } from './types.js';

/**
 * The listing card uses the card version's title, authors, status, DOI and version tag:
 * the newest version in `LISTING_CARD_STATUSES`, else the newest finished version. That is the
 * version the details page shows, so a newer UNPUBLISHED / REJECTED / RETRACTED version
 * does not hide the latest PUBLISHED one.
 *
 * `is_listed = true` guarantees a finished version, and the card never picks a
 * DRAFT/INCOMPLETE one, so it never surfaces unfinished content.
 */

/** Editorial tags on a listing row. */
export function formatIndexItemTags(rows: IndexListingRow['tags']): TagDTO[] {
  return rows.map((row) => ({ id: row.tag.id, name: row.tag.name, label: row.tag.label }));
}

/** The DOI the card shows: a registered one first, then the card version's, then the work's. */
export function formatIndexItemDoi(row: Pick<IndexListingRow, 'doi' | 'work' | 'cardVersion'>) {
  return doiUtils.normalize(
    resolveSiteWorkDoi({
      submission: row.doi,
      workVersion: row.cardVersion?.work_version.doi,
      work: row.work?.doi,
    }),
  );
}

export function formatSubmissionsIndexItems(
  ctx: SiteContext,
  rows: IndexListingRow[],
): SubmissionsIndexItem[] {
  return rows.map((row) => {
    const work = row.cardVersion?.work_version;
    const kindContent = coerceToObject(row.kind.content);
    const collectionContent = coerceToObject(row.collection.content);
    const status = row.cardVersion?.status ?? 'UNKNOWN';
    const workflow = getConfiguredWorkflow(ctx, row.collection.workflow);
    return {
      id: row.id,
      title: work?.title ?? '',
      authors: (work?.authors ?? [])
        .filter((name) => typeof name === 'string' && name.trim().length > 0)
        .map((name) => ({ name })),
      datePublished: row.date_published ?? undefined,
      dateFirstSubmitted: row.date_created,
      dateLastUpdated: row.activity[0]?.date_created ?? row.date_created,
      doi: formatIndexItemDoi(row),
      versionTag: row.versionTag,
      versionCount: row._count.versions,
      status,
      statusLabel: workflow.states[status]?.label ?? status,
      publishedVersion: row.publishedVersion,
      retractedVersion: row.retractedVersion,
      kind: {
        id: row.kind.id,
        name: row.kind.name,
        content: kindContent,
      },
      collection: {
        id: row.collection.id,
        name: row.collection.name,
        slug: row.collection.slug,
        workflow: row.collection.workflow,
        open: row.collection.open,
        content: collectionContent,
      },
      tags: formatIndexItemTags(row.tags),
    };
  });
}
