import type { Route } from './+types/route';
import { z } from 'zod';
import { canonicalWorkRelationTerm } from '@curvenote/common';
import { httpError } from '@curvenote/scms-core';
import { validate, withContext } from '@curvenote/scms-server';
import { SEMI_STATIC_BURST_PROTECTION, vercelCacheHeaders } from 'app/lib/vercel-cache';
import { publicSiteCors } from 'app/lib/cors';
import { loadRelationSubjects } from './subjects.server';

/** Default page size, as in the site works listing. */
const DEFAULT_SUBJECTS_LIMIT = 10;

const SiteNameParam = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined),
  z.string().min(1).max(64).optional(),
);

const ParamsSchema = z.object({
  object_site: SiteNameParam,
  subject_site: SiteNameParam,
  /** The publication date of each subject's newest matching object; newest first by default. */
  sort: z.enum(['latest_desc', 'latest_asc']).default('latest_desc'),
  limit: z.number().int().min(1).max(500).default(DEFAULT_SUBJECTS_LIMIT),
  page: z.number().int().min(0).default(0),
});

/** Public content only, so any origin may read it, as with a public site's listings. */
const PUBLIC = { private: false };

/**
 * `GET …/relations/subjects?relation=<term>` — the distinct things that have a relation, across all
 * public sites. A term reads as "subject term object" and this lists the subjects: with `hasReview`,
 * every preprint that has a review; with `isReviewOf`, every review. A subject is a hosted work (the
 * site listing's DTO) or an identifier, whichever the edges hold. Each says how many matching objects
 * it has (`count`) and the newest publication date at either end of its edges (`latest`).
 *
 * - `relation` (required): any term, forward or inverse. There is no direction parameter.
 * - `object_site`, `subject_site` (optional): only objects, or subjects, that are works published on
 *   this site. An identifier never matches.
 * - `sort`: `latest_desc` (default) or `latest_asc`.
 * - `limit` (default 10, at most 500) and `page` (from 0): offset pagination, in the database.
 *
 * Only works published on public sites count, at either end, whoever asks, so the answer is cached
 * like `/v1/relations`.
 */
export async function loader(args: Route.LoaderArgs) {
  const ctx = await withContext(args);
  return publicSiteCors(PUBLIC, args.request, async () => {
    const params = new URL(args.request.url).searchParams;
    const relation = params.get('relation')?.trim();
    if (!relation) throw httpError(400, 'relation is required');
    if (!canonicalWorkRelationTerm(relation)) {
      throw httpError(400, `${relation} is not a work relation term`);
    }
    const { object_site, subject_site, sort, limit, page } = validate(ParamsSchema, {
      object_site: params.get('object_site') ?? undefined,
      subject_site: params.get('subject_site') ?? undefined,
      sort: params.get('sort') ?? undefined,
      limit: params.has('limit') ? parseInt(params.get('limit')!, 10) : undefined,
      page: params.has('page') ? parseInt(params.get('page')!, 10) : undefined,
    });

    const dto = await loadRelationSubjects(ctx, {
      relation,
      objectSite: object_site,
      subjectSite: subject_site,
      sort,
      page,
      limit,
    });
    return Response.json(dto, { headers: vercelCacheHeaders(SEMI_STATIC_BURST_PROTECTION) });
  });
}
