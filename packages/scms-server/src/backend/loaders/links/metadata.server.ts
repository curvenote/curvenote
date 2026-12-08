import {
  hasDotSegment,
  normalizeWorkRelationIdentifier,
  type ExternalWorkDTO,
  type WorkRelationIdentifierType,
} from '@curvenote/common';
import { KnownJobTypes } from '@curvenote/scms-core/server';
import { Prisma } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';
import { getConfig } from '../../../app-config.server.js';
import { enqueueAndDispatchJob } from '../../jobs/enqueue/enqueueAndDispatchJob.server.js';
import { getPrismaClient } from '../../prisma.server.js';
import {
  LINK_METADATA_KEY_MAX,
  linkMetadataConfig,
  type LinkMetadataConfig,
  type LinkMetadataStatus,
} from './config.js';
import { externalWorkFromCsl } from './csl.js';
import { sharedRequestLimiter, type RequestLimiter } from './limiter.server.js';

/**
 * The link metadata cache (`LinkMetadata`): what a source says about a DOI we don't host, one row
 * per normalized key, holding the source's raw response. Every caller goes through this module, so
 * the key format, the source and the fetching live in one place.
 *
 * - A key has one source, decided by its kind: `doi:` keys come from doi.org (CSL-JSON, which is
 *   Crossref's record for a Crossref DOI and DataCite's for a DataCite one).
 * - A row is current until its `expires_at` (null never expires; `api.linkMetadata.ttlMinutes`).
 *   An expired row is fetched again when something next asks for it; there is no schedule.
 * - A failed refetch of a found row keeps its data, and only moves its expiry.
 */

export type LinkMetadataRow = {
  key: string;
  source: string;
  status: LinkMetadataStatus;
  /**
   * The source's response when found; why it got none (`LinkMetadataProblem`) when missing or
   * failed. Rows written before the problem was recorded hold null.
   */
  data: unknown;
  fetched_at: string;
  expires_at: string | null;
};

/** Where `doi:` keys are fetched from. */
export const DOI_SOURCE = 'doi.org';
/** Most keys one FETCH_LINK_METADATA job takes: well inside the queue drain's 5 minutes. */
export const LINK_METADATA_JOB_KEYS = 50;
/**
 * How long an API response waits for DOIs it has no row for. Rare, since register-works fetches
 * ahead, and the responses are edge-cached; what isn't back in time is queued.
 */
export const EXTERNAL_WORK_BUDGET_MS = 1_500;
/**
 * Most requests to a source at once, per instance: Crossref's concurrency limit for the polite
 * pool. The shared requests-a-second limit (`api.linkMetadata.requestsPerSecond`) bounds the total.
 */
const MAX_CONCURRENT = 3;
/**
 * How long a fetch outside an API response (a FETCH_LINK_METADATA job) may wait for the request
 * limit: well inside the queue drain's 5 minutes. What is still waiting then is queued again.
 */
export const LINK_METADATA_WAIT_MS = 210_000;
/** The request limiter's key in `RateLimitCounter`. */
const DOI_ORG_LIMIT_KEY = 'link-metadata:doi.org';
const REQUEST_TIMEOUT_MS = 5_000;
/**
 * Most bytes a source's response may be before it is refused: well past Crossref's largest
 * records, small enough that a hostile or broken source can't fill the database or memory.
 * The stored `data` can never be bigger than this, so the public responses that echo it stay
 * bounded too.
 */
export const MAX_CSL_BODY_BYTES = 1_000_000;
/**
 * The hosts a DOI's redirect may send us to, with their subdomains: doi.org itself and the DOI
 * registration agencies' metadata services. doi.org sends a CSL-JSON ask on in one hop:
 * Crossref's to `api.crossref.org`, DataCite's to `data.crosscite.org`, mEDRA's to
 * `data.medra.org` and JaLC's to `japanlinkcenter.org` (checked against doi.org, 2026-11-28). A
 * DOI with no CSL-JSON is sent to the landing page its registrant chose instead, so anything else
 * (an internal address or an arbitrary third party) is refused rather than fetched.
 */
const REDIRECT_HOST_SUFFIXES = [
  'doi.org',
  'crossref.org',
  'datacite.org',
  'crosscite.org',
  'medra.org',
  'japanlinkcenter.org',
];
/** Most redirects to follow: doi.org answers a CSL-JSON ask with one hop in practice. */
const MAX_REDIRECTS = 4;
const DOI_PREFIX = 'doi:';
/**
 * The reasons a fetch is refused rather than failed: asking again gets the same answer, so the row
 * is `missing` and waits a day, but a `found` row it lands on keeps its data, and it is logged.
 */
const REFUSED_REASONS = ['too-large', 'redirect', 'too-many-redirects'] as const;

/**
 * The cache key for an identifier, or null for one that can't be cached (an invalid DOI, or a type
 * we don't fetch yet: only DOIs for now).
 */
export function linkMetadataKey(type: WorkRelationIdentifierType, value: string): string | null {
  if (type !== 'doi') return null;
  const doi = normalizeWorkRelationIdentifier('doi', value);
  return doi ? `${DOI_PREFIX}${doi}` : null;
}

function doiOfKey(key: string): string | null {
  if (
    !key.startsWith(DOI_PREFIX) ||
    key.length <= DOI_PREFIX.length ||
    key.length > LINK_METADATA_KEY_MAX
  ) {
    return null;
  }
  const doi = key.slice(DOI_PREFIX.length);
  // A `.`/`..` segment would fetch a different doi.org path than the key names
  return hasDotSegment(doi) ? null : doi;
}

/** Keys this module can fetch, once each. */
function fetchableKeys(keys: readonly string[]): string[] {
  return [...new Set(keys)].filter((key) => doiOfKey(key) !== null);
}

export function isLinkMetadataCurrent(row: LinkMetadataRow, now = new Date()): boolean {
  return row.expires_at === null || row.expires_at > now.toISOString();
}

/** The cached rows for these keys, current or not. Reads only. */
export async function dbGetLinkMetadata(
  keys: readonly string[],
): Promise<Map<string, LinkMetadataRow>> {
  const unique = [...new Set(keys)];
  if (unique.length === 0) return new Map();
  const prisma = await getPrismaClient();
  const rows = await prisma.linkMetadata.findMany({ where: { key: { in: unique } } });
  return new Map(rows.map((row) => [row.key, row as LinkMetadataRow]));
}

/**
 * Why a fetch got no record, kept in `data` on a `missing` or `failed` row so failures can be
 * diagnosed from the table: a rate limit, a slow source, or a network problem.
 */
export type LinkMetadataProblem = {
  /**
   * `http`: the source answered with `status`. `too-large`: its body passed `MAX_CSL_BODY_BYTES`.
   * `redirect`: the answer pointed somewhere `REDIRECT_HOST_SUFFIXES` doesn't allow.
   * `too-many-redirects`: the chain was still redirecting after `MAX_REDIRECTS` hops. The others:
   * no usable answer.
   */
  reason:
    | 'http'
    | 'timeout'
    | 'network'
    | 'invalid-json'
    | 'not-a-record'
    | (typeof REFUSED_REASONS)[number];
  /** The HTTP status, for `http`. */
  status?: number;
  /**
   * The host that answered, for `http` — a 429 or 5xx may come from the registry doi.org sent us
   * to (`api.crossref.org`, `data.crosscite.org`), not from doi.org. For `redirect`, the refused
   * host; for `too-many-redirects`, the last one asked for.
   */
  host?: string;
  /** A 429's or 5xx's `Retry-After`, as sent. */
  retry_after?: string;
  /** The error's code (`ECONNRESET`), for `network`, when it has one. */
  code?: string;
  /** The error's message, for `network`, at most 200 characters. */
  message?: string;
  /** How long the request took, so a slow source and a refusing one can be told apart. */
  elapsed_ms: number;
};

type FetchResult =
  { status: 'found'; data: unknown } | { status: 'missing' | 'failed'; data: LinkMetadataProblem };
type FetchImpl = typeof fetch;

const MAX_MESSAGE_LENGTH = 200;

/**
 * What a network error says about itself. fetch (undici) throws a bare `TypeError: fetch failed`
 * and puts the reason in `cause`: a code (`ECONNRESET`) when it has one, and a message either way
 * (`bad port`, `getaddrinfo ENOTFOUND …`).
 */
function networkDetail(error: unknown): Pick<LinkMetadataProblem, 'code' | 'message'> {
  const cause = (error as { cause?: { code?: unknown; message?: unknown } } | undefined)?.cause;
  const code = typeof cause?.code === 'string' ? cause.code : undefined;
  const raw =
    typeof cause?.message === 'string' && cause.message
      ? cause.message
      : error instanceof Error
        ? error.message
        : undefined;
  const message = raw?.slice(0, MAX_MESSAGE_LENGTH);
  return { ...(code ? { code } : {}), ...(message ? { message } : {}) };
}

/**
 * Where a redirect answer points, resolved against the URL it answered, and whether fetching it
 * is allowed: https on a `REDIRECT_HOST_SUFFIXES` host, on the default port and with no
 * credentials. Null when the response isn't a 3xx with a usable `Location`; the caller decides
 * what a bare 3xx means.
 */
function redirectTarget(
  response: Response,
  fromUrl: string,
): { url: string; host: string; allowed: boolean } | null {
  if (response.status < 300 || response.status >= 400) return null;
  const location = response.headers.get('location');
  if (!location) return null;
  let target: URL;
  try {
    target = new URL(location, fromUrl);
  } catch {
    return null;
  }
  const allowed =
    target.protocol === 'https:' &&
    // fetch refuses a URL with credentials, which would make this a `failed` row retried every
    // ten minutes, not a refusal
    !target.username &&
    !target.password &&
    !target.port &&
    REDIRECT_HOST_SUFFIXES.some(
      (suffix) => target.hostname === suffix || target.hostname.endsWith(`.${suffix}`),
    );
  return { url: target.toString(), host: target.host, allowed };
}

/** The host of the response's final URL, after redirects; none when the URL is unknown. */
function answeringHost(response: Response): Pick<LinkMetadataProblem, 'host'> {
  try {
    return response.url ? { host: new URL(response.url).host } : {};
  } catch {
    return {};
  }
}

function isRefused(reason: LinkMetadataProblem['reason']): boolean {
  return (REFUSED_REASONS as readonly string[]).includes(reason);
}

/** Thrown by `readBoundedJson` when the body passes its byte cap. */
class BodyTooLargeError extends Error {}

/**
 * Stops downloading a body we won't read. An unread body keeps streaming in the background after
 * the fetch returns, holding the connection while the next fetch takes this one's slot, and with
 * redirects followed the server sending it can be any publisher's.
 */
async function discard(response: Response) {
  await response.body?.cancel().catch(() => {});
}

/**
 * The response body as parsed JSON, or a throw once it is over `maxBytes`. `response.json()`
 * alone has no size limit, so the body is read by chunks and counted: a declared length over the
 * cap is refused up front, and an undeclared or dishonest length is caught as it streams.
 */
async function readBoundedJson(response: Response, maxBytes: number): Promise<unknown> {
  const declared = Number(response.headers.get('content-length'));
  if (declared > maxBytes) {
    await discard(response);
    throw new BodyTooLargeError('response body too large');
  }
  const body = response.body;
  if (!body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).length > maxBytes) {
      throw new BodyTooLargeError('response body too large');
    }
    return JSON.parse(text);
  }
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        text += decoder.decode();
        break;
      }
      size += value.byteLength;
      if (size > maxBytes) throw new BodyTooLargeError('response body too large');
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return JSON.parse(text);
}

/**
 * One DOI from doi.org, as CSL-JSON. Never throws: a problem is a `failed` (or, for a DOI doi.org
 * has no record of or one over `MAX_CSL_BODY_BYTES`, `missing`) result whose `data` says why.
 */
export async function fetchDoiCsl(
  doi: string,
  opts: { contactEmail?: string; fetch?: FetchImpl; timeoutMs?: number; now?: () => number } = {},
): Promise<FetchResult> {
  const now = opts.now ?? Date.now;
  const started = now();
  const problem = (fields: Omit<LinkMetadataProblem, 'elapsed_ms'>): LinkMetadataProblem => ({
    ...fields,
    elapsed_ms: Math.max(0, Math.round(now() - started)),
  });
  const path = doi.split('/').map(encodeURIComponent).join('/');
  const doFetch = opts.fetch ?? fetch;
  const init = {
    headers: {
      Accept: 'application/vnd.citationstyles.csl+json',
      'User-Agent': opts.contactEmail
        ? `Curvenote-SCMS (mailto:${opts.contactEmail})`
        : 'Curvenote-SCMS',
    },
    // Redirects are followed by hand, so each hop's target can be checked: the answer to a
    // crafted DOI's redirect otherwise comes from wherever the registration points it.
    redirect: 'manual' as const,
    signal: AbortSignal.timeout(opts.timeoutMs ?? REQUEST_TIMEOUT_MS),
  };
  let response: Response;
  try {
    let url = `https://doi.org/${path}`;
    for (let redirects = 0; ; redirects += 1) {
      response = await doFetch(url, init);
      const target = redirectTarget(response, url);
      if (target === null) {
        // A 3xx with no usable Location is a broken answer, not a DOI with no record: it is
        // failed, not missing, so it can't clobber a found row
        if (response.status >= 300 && response.status < 400) {
          await discard(response);
          return {
            status: 'failed',
            data: problem({ reason: 'http', status: response.status, ...answeringHost(response) }),
          };
        }
        break;
      }
      await discard(response);
      // Refusing is deterministic, like a body over the cap, so it is `missing` not `failed`
      if (!target.allowed) {
        return { status: 'missing', data: problem({ reason: 'redirect', host: target.host }) };
      }
      if (redirects >= MAX_REDIRECTS) {
        return {
          status: 'missing',
          data: problem({ reason: 'too-many-redirects', host: target.host }),
        };
      }
      url = target.url;
    }
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    return {
      status: 'failed',
      data: timedOut
        ? problem({ reason: 'timeout' })
        : problem({ reason: 'network', ...networkDetail(error) }),
    };
  }
  if (response.status === 429 || response.status >= 500) {
    await discard(response);
    const retryAfter = response.headers.get('retry-after');
    return {
      status: 'failed',
      data: problem({
        reason: 'http',
        status: response.status,
        ...answeringHost(response),
        ...(retryAfter ? { retry_after: retryAfter } : {}),
      }),
    };
  }
  // 404: no such DOI. 406 and 204: its registry has no CSL-JSON for it.
  if (!response.ok || response.status === 204) {
    await discard(response);
    return {
      status: 'missing',
      data: problem({ reason: 'http', status: response.status, ...answeringHost(response) }),
    };
  }
  let data: unknown;
  try {
    data = await readBoundedJson(response, MAX_CSL_BODY_BYTES);
  } catch (error) {
    // The same body comes back next time, so it is kept as long as a DOI with no record
    if (error instanceof BodyTooLargeError) {
      return { status: 'missing', data: problem({ reason: 'too-large' }) };
    }
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    return {
      status: 'failed',
      data: problem({ reason: timedOut ? 'timeout' : 'invalid-json' }),
    };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { status: 'failed', data: problem({ reason: 'not-a-record' }) };
  }
  return { status: 'found', data };
}

function expiresAt(status: LinkMetadataStatus, now: Date, config: LinkMetadataConfig) {
  const minutes = config.ttlMinutes[status];
  return minutes === null ? null : new Date(now.getTime() + minutes * 60_000).toISOString();
}

/**
 * Writes a fetch result. A `failed` result, or a refused one (`REFUSED_REASONS`: the source grew
 * past our cap, or its redirect moved somewhere we don't follow), over a `found` row keeps the
 * row's data and source and only moves its expiry, so a source that is down, oversized or
 * redirected never loses what we had.
 */
async function dbUpsertLinkMetadata(
  key: string,
  source: string,
  result: FetchResult,
  config: LinkMetadataConfig,
): Promise<LinkMetadataRow> {
  const prisma = await getPrismaClient();
  const now = new Date();
  const data = JSON.stringify(result.data);
  const keep = Prisma.sql`(
    EXCLUDED."status" = 'failed'
    OR (EXCLUDED."status" = 'missing' AND EXCLUDED."data" ->> 'reason' IN (${Prisma.join([...REFUSED_REASONS])}))
  ) AND "LinkMetadata"."status" = 'found'`;
  const [row] = await prisma.$queryRaw<LinkMetadataRow[]>`
    INSERT INTO "LinkMetadata" ("key", "source", "status", "data", "fetched_at", "expires_at")
    VALUES (${key}, ${source}, ${result.status}, ${data}::jsonb, ${now.toISOString()}, ${expiresAt(result.status, now, config)})
    ON CONFLICT ("key") DO UPDATE SET
      "source" = CASE WHEN ${keep} THEN "LinkMetadata"."source" ELSE EXCLUDED."source" END,
      "status" = CASE WHEN ${keep} THEN "LinkMetadata"."status" ELSE EXCLUDED."status" END,
      "data" = CASE WHEN ${keep} THEN "LinkMetadata"."data" ELSE EXCLUDED."data" END,
      "fetched_at" = CASE WHEN ${keep} THEN "LinkMetadata"."fetched_at" ELSE EXCLUDED."fetched_at" END,
      "expires_at" = EXCLUDED."expires_at"
    RETURNING "key", "source", "status", "data", "fetched_at", "expires_at"
  `;
  return row;
}

// Requests to sources, at most MAX_CONCURRENT at once in this instance. A finished request hands
// its slot straight to the next one waiting, so the count never goes over.
let active = 0;
const waiting: (() => void)[] = [];
async function withSlot<T>(run: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve));
  else active += 1;
  try {
    return await run();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active -= 1;
  }
}

/**
 * Fetches in progress in this instance, so two callers asking for one key share a request. Null
 * when the fetch was put off: the request limit had no room before its deadline.
 */
const inFlight = new Map<string, Promise<LinkMetadataRow | null>>();

let doiOrgLimiter: { perSecond: number; limiter: RequestLimiter } | undefined;
function limiterFor(config: LinkMetadataConfig): RequestLimiter {
  if (doiOrgLimiter?.perSecond !== config.requestsPerSecond) {
    doiOrgLimiter = {
      perSecond: config.requestsPerSecond,
      limiter: sharedRequestLimiter(DOI_ORG_LIMIT_KEY, config.requestsPerSecond),
    };
  }
  return doiOrgLimiter.limiter;
}

export type FetchLinkMetadataDeps = {
  fetch?: FetchImpl;
  config?: LinkMetadataConfig;
  limiter?: RequestLimiter;
};

function fetchAndStore(
  key: string,
  config: LinkMetadataConfig,
  deps: FetchLinkMetadataDeps,
  deadline: number,
): Promise<LinkMetadataRow | null> {
  const running = inFlight.get(key);
  if (running) return running;
  const doi = doiOfKey(key)!;
  const limiter = deps.limiter ?? limiterFor(config);
  const promise = withSlot(async () => {
    // Put off, not failed: no request was made, so nothing is written
    if (!(await limiter.acquire(deadline))) return null;
    const result = await fetchDoiCsl(doi, { contactEmail: config.contactEmail, fetch: deps.fetch });
    if (
      result.status === 'failed' ||
      (result.status === 'missing' && isRefused(result.data.reason))
    ) {
      // A DOI is public, so it is logged: a failure can be looked up in the table
      console.warn('[links] doi.org fetch failed', { doi, ...result.data });
    }
    return dbUpsertLinkMetadata(key, DOI_SOURCE, result, config);
  }).finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}

/**
 * The rows for these keys, fetching those with no row or an expired one, within the shared request
 * limit. With `budgetMs` (an API response), waits that long at most: a fetch still running then
 * finishes and is written if the instance lives, and every key not back in time is queued as a
 * job, so it is fetched either way. Without it (a job), a key may wait `waitMs` for the limit; a
 * key still waiting then is left out, for the caller to queue again.
 * @returns every row it has for the keys, current or (when its refetch didn't finish) not
 */
export async function fetchLinkMetadata(
  keys: readonly string[],
  opts: FetchLinkMetadataDeps & {
    budgetMs?: number;
    waitMs?: number;
    /**
     * Called for each key the request limit put off: no request was made. A key whose fetch or
     * write threw is not put off; it is left out without this call.
     */
    onDeferred?: (key: string) => void;
  } = {},
): Promise<Map<string, LinkMetadataRow>> {
  const wanted = fetchableKeys(keys);
  const rows = await dbGetLinkMetadata(wanted);
  const now = new Date();
  const due = wanted.filter((key) => {
    const row = rows.get(key);
    return !row || !isLinkMetadataCurrent(row, now);
  });
  if (due.length === 0) return rows;

  const config = opts.config ?? linkMetadataConfig(await getConfig());
  const deadline = Date.now() + (opts.budgetMs ?? opts.waitMs ?? LINK_METADATA_WAIT_MS);
  const pending = new Set(due);
  const all = Promise.all(
    due.map((key) =>
      fetchAndStore(key, config, opts, deadline).then(
        (row) => {
          // A key put off by the request limit stays pending
          if (!row) {
            opts.onDeferred?.(key);
            return;
          }
          rows.set(key, row);
          pending.delete(key);
        },
        (error) => {
          pending.delete(key);
          console.error('[links] could not store link metadata', { key, error });
        },
      ),
    ),
  );
  if (opts.budgetMs === undefined) {
    await all;
    return rows;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const budget = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, opts.budgetMs);
  });
  await Promise.race([all, budget]);
  clearTimeout(timer);
  const late = [...pending];
  if (late.length > 0) {
    await queueLinkMetadata(late).catch((error) =>
      console.error('[links] could not queue link metadata', { keys: late.length, error }),
    );
  }
  return new Map(rows);
}

/**
 * The keys already in a FETCH_LINK_METADATA job that hasn't finished, so a harvest's dry run and
 * the real call after it don't queue a DOI twice. Reads only QUEUED and RUNNING jobs
 * (`Job(status, scheduled_at)`), of which there are few.
 */
async function dbKeysInPendingJobs(
  keys: readonly string[],
  excludeJobId?: string,
): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  const prisma = await getPrismaClient();
  const rows = await prisma.$queryRaw<{ key: string }[]>`
    SELECT DISTINCT k.key
    FROM "Job" j, jsonb_array_elements_text(j.payload::jsonb -> 'keys') AS k(key)
    WHERE j.status IN ('QUEUED', 'RUNNING')
      AND j.job_type = ${KnownJobTypes.FETCH_LINK_METADATA}
      ${excludeJobId ? Prisma.sql`AND j.id <> ${excludeJobId}` : Prisma.empty}
      AND k.key = ANY(${[...keys]})
  `;
  return new Set(rows.map((row) => row.key));
}

/**
 * Queues FETCH_LINK_METADATA jobs, at most LINK_METADATA_JOB_KEYS keys each, for the keys with no
 * row or an expired one that no unfinished job has already. Keys with a current row cost one
 * lookup and queue nothing.
 * @returns how many keys were queued, and the jobs
 */
export async function queueLinkMetadata(
  keys: readonly string[],
  opts: {
    invokedById?: string;
    /** A running job queueing what it couldn't fetch: its own keys don't count as pending. */
    excludeJobId?: string;
  } = {},
): Promise<{ queued: number; jobIds: string[] }> {
  const wanted = fetchableKeys(keys);
  const rows = await dbGetLinkMetadata(wanted);
  const now = new Date();
  const stale = wanted.filter((key) => {
    const row = rows.get(key);
    return !row || !isLinkMetadataCurrent(row, now);
  });
  const pending = await dbKeysInPendingJobs(stale, opts.excludeJobId);
  const due = stale.filter((key) => !pending.has(key));
  const jobIds: string[] = [];
  for (let i = 0; i < due.length; i += LINK_METADATA_JOB_KEYS) {
    const jobId = uuidv7();
    await enqueueAndDispatchJob({
      job_id: jobId,
      job_type: KnownJobTypes.FETCH_LINK_METADATA,
      payload: { keys: due.slice(i, i + LINK_METADATA_JOB_KEYS) },
      ...(opts.invokedById ? { invoked_by_id: opts.invokedById } : {}),
    });
    jobIds.push(jobId);
  }
  return { queued: due.length, jobIds };
}

/** The work-shaped fields of a found row; null for any other row or one it can't shape. */
export function externalWorkOf(row: LinkMetadataRow | undefined): ExternalWorkDTO | null {
  if (!row || row.status !== 'found') return null;
  const doi = doiOfKey(row.key);
  if (!doi || row.source !== DOI_SOURCE) return null;
  try {
    return externalWorkFromCsl(row.data, doi);
  } catch {
    // A cached record the upstream gave in a shape externalWorkFromCsl can't read is dropped,
    // not echoed: one bad row must not fail the whole response.
    return null;
  }
}

/**
 * The external work for each identifier, for an API response: read from the cache, and fetched
 * within `budgetMs` for keys it doesn't have (queued if they aren't back in time). Never throws:
 * when the cache can't be read, every identifier comes back null and the response still goes out.
 * @returns a function from an identifier to its external work, or null
 */
export async function externalWorksFor(
  identifiers: readonly { type: WorkRelationIdentifierType; value: string }[],
  opts: FetchLinkMetadataDeps & { budgetMs?: number } = {},
): Promise<
  (identifier: { type: WorkRelationIdentifierType; value: string }) => ExternalWorkDTO | null
> {
  const keyOf = (identifier: { type: WorkRelationIdentifierType; value: string }) =>
    linkMetadataKey(identifier.type, identifier.value);
  const keys = identifiers.flatMap((identifier) => {
    const key = keyOf(identifier);
    return key ? [key] : [];
  });
  let rows = new Map<string, LinkMetadataRow>();
  if (keys.length > 0) {
    try {
      rows = await fetchLinkMetadata(keys, opts);
    } catch (error) {
      console.error('[links] could not read link metadata', { keys: keys.length, error });
    }
  }
  return (identifier) => {
    const key = keyOf(identifier);
    return key ? externalWorkOf(rows.get(key)) : null;
  };
}
