import { isDoiContentType } from '@curvenote/scms-core';
import type { DoiContentType } from '@curvenote/scms-core';
import { dbGetSiteKinds } from '../kinds.db.server.js';
import { kindTitle } from '../kinds.utils.js';
import { PUBLISHED } from '../registration/commit.server.js';
import type { DoiDeps, DoiTx, EligibleKindDTO } from './types.js';

type Reader = Pick<DoiDeps['prisma'], 'submissionKind' | 'submission'> | DoiTx;

type SetKindContentTypeInput = { siteId: string; kindId: string; value: DoiContentType | null };

/**
 * `site_id` in the where keeps another site's kind out. A kind deleted since it was read makes
 * this throw P2025, which commitDoiWrite answers as stale.
 */
export function dbSetKindContentType(
  tx: DoiTx,
  { siteId, kindId, value }: SetKindContentTypeInput,
) {
  return tx.submissionKind.update({
    where: { id: kindId, site_id: siteId },
    data: { doi_content_type: value, date_modified: new Date().toISOString() },
    select: { id: true },
  });
}

/** The Eligible Submission Kinds card's rows, in name order, with each kind's published submissions. */
export async function dbListKindMappings(
  client: Reader,
  siteId: string,
): Promise<EligibleKindDTO[]> {
  const [kinds, published] = await Promise.all([
    dbGetSiteKinds(client, siteId),
    client.submission.groupBy({
      by: ['kind_id'],
      where: { site_id: siteId, versions: { some: { status: PUBLISHED } } },
      _count: { id: true },
    }),
  ]);
  const publishedByKind = new Map(published.map((group) => [group.kind_id, group._count.id]));
  return kinds.map((kind) => ({
    id: kind.id,
    title: kindTitle(kind),
    doiContentType: isDoiContentType(kind.doi_content_type) ? kind.doi_content_type : null,
    publishedCount: publishedByKind.get(kind.id) ?? 0,
  }));
}

type SubmissionKindIdInput = { siteId: string; submissionId: string };

export async function dbGetSubmissionKindId(
  client: Reader,
  { siteId, submissionId }: SubmissionKindIdInput,
): Promise<string | null> {
  const submission = await client.submission.findFirst({
    where: { id: submissionId, site_id: siteId },
    select: { kind_id: true },
  });
  return submission?.kind_id ?? null;
}
