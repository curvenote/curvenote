import type { Route } from './+types/route';
import { z } from 'zod';
import { canonicalWorkRelationTerm, normalizeWorkRelationIdentifier } from '@curvenote/common';
import { httpError } from '@curvenote/scms-core';
import { validate, withContext } from '@curvenote/scms-server';
import { SEMI_STATIC_BURST_PROTECTION, vercelCacheHeaders } from 'app/lib/vercel-cache';
import { publicSiteCors } from 'app/lib/cors';
import { loadRelations } from './relations.server';

/** Default page size: a preprint has a handful of reviews and responses, so one page is usual. */
const DEFAULT_RELATIONS_LIMIT = 50;

const ParamsSchema = z.object({
  limit: z.number().int().min(1).max(500).default(DEFAULT_RELATIONS_LIMIT),
  page: z.number().int().min(0).default(0),
});

/** Public content only, so any origin may read it, as with a public site's listings. */
const PUBLIC = { private: false };

/**
 * `GET …/relations?doi=<doi>` — what relates to a DOI through work relations, across all public
 * sites: for a preprint's DOI, its reviews and the authors' response; for a review's DOI, the
 * review itself (`work`), the preprint it reviews and the response to it (`items`). A related
 * work is the site listing's DTO for the site it is published on, so `links.html` is its public
 * page; something not hosted is listed by its identifier. Each item says how it relates to the DOI.
 *
 * - `doi` (required): a DOI, a `doi:` DOI or a DOI URL. A preprint version suffix (`…v2`) is dropped for the prefixes that use one.
 * - `type` (optional): only relations with this term, forward or inverse (`hasReview`).
 * - `limit` (default 50, at most 500) and `page` (from 0): offset pagination over `items`.
 *
 * Only works published on public sites are shown, whoever asks, so the answer is cached like the
 * site-less DOI resolver's.
 */
export async function loader(args: Route.LoaderArgs) {
  const ctx = await withContext(args);
  return publicSiteCors(PUBLIC, args.request, async () => {
    const params = new URL(args.request.url).searchParams;
    const raw = params.get('doi')?.trim();
    if (!raw) throw httpError(400, 'doi is required');
    const doi = normalizeWorkRelationIdentifier('doi', raw);
    if (!doi) throw httpError(400, `${raw} is not a DOI`);
    const type = params.get('type')?.trim() || undefined;
    if (type && !canonicalWorkRelationTerm(type)) {
      throw httpError(400, `${type} is not a work relation term`);
    }
    const { limit, page } = validate(ParamsSchema, {
      limit: params.has('limit') ? parseInt(params.get('limit')!, 10) : undefined,
      page: params.has('page') ? parseInt(params.get('page')!, 10) : undefined,
    });

    const dto = await loadRelations(ctx, doi, { type, page, limit, asWritten: raw });
    return Response.json(dto, { headers: vercelCacheHeaders(SEMI_STATIC_BURST_PROTECTION) });
  });
}
