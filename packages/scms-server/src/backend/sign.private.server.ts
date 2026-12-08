import type { HostSpec } from '@curvenote/common';
import { ensureTrailingSlash } from '@curvenote/scms-core/server';
import { createHmac } from 'crypto';
import jwt from 'jsonwebtoken';
import type { DBO as SiteDBO } from './loaders/sites/get.server.js';
import type { Context } from './context.server.js';
import { cdnKeyFolders, isPlainName, isUuid } from './cdnKeys.js';

export async function getSitePublicKey(
  site: SiteDBO,
  propertyPublicKey: string,
): Promise<string | null> {
  if (site.private) {
    return propertyPublicKey.replace(/\\n/g, '\n');
  }
  return null;
}

/**
 * Whether a URL prefix's folders (`<cdn>/<these>/`) are one private signing may sign: a work
 * version's folder (`<uuid>/…`), a submission's assets
 * (`sub/<submission id>/…`, from `signSubmissionAssets`), or an older or ETL key of two or more folders that is not under `sub/`
 * (`abc/123`, `Imported_Folder/May_2024/10/1101/…`). Never the root, a single folder that is
 * not a UUID (`sub`, `a`), or a path with an empty, `.` or `..` folder.
 */
function isSignableFolderPath(segments: string[]): boolean {
  if (segments.length === 0 || !segments.every((segment) => isPlainName(segment))) return false;
  if (isUuid(segments[0])) return true;
  if (segments[0] === 'sub') return segments.length >= 2;
  return segments.length >= 2;
}

/**
 * The folders a work version's `cdn_key` names (dots are folders), when it may be signed. A key
 * whose first folder is a UUID is signed only when the UUID is the whole key: `<uuid>/files` would
 * be a folder of the work whose key is that UUID. Callers sign the whole key's
 * folder, `<cdn>/<key>/`, never a shorter prefix.
 */
function isSignableCdnKey(key: string): boolean {
  const segments = cdnKeyFolders(key);
  if (isUuid(segments[0]) && segments.length > 1) return false;
  // A work version's key is never a submission's folder
  return segments[0] !== 'sub' && isSignableFolderPath(segments);
}

/**
 * Whether `token` lets its bearer see a private site found by `hostname` in
 * GET /v1/sites?hostname=.
 *
 * It is the token a theme sends for a private site (see SiteContext.verifySiteToken): signed
 * with the property key, with the private-site subject. It names the hostname instead of the
 * site, because the theme looks its site up by hostname before it knows the site's name.
 */
export function verifyPrivateSiteHostnameToken(
  ctx: Context,
  token: string,
  hostname: string,
): boolean {
  const key = ctx.$config.api.propertyPublicKey?.replace(/\\n/g, '\n');
  if (!key) return false;
  try {
    const claims = jwt.verify(token, key, { subject: ctx.$config.api.privateSiteClaimSubject });
    if (!claims || typeof claims !== 'object' || typeof claims.aud !== 'string') return false;
    return claims.hostname === hostname;
  } catch {
    return false;
  }
}

/**
 * For use with private sites, this function will generate a signed CDN query
 * scoped to the baseURL.
 *
 * Uses Google CDN signed URLs with URL prefix:
 * https://cloud.google.com/cdn/docs/using-signed-urls#programmatically_create_signed_urls_with_a_url_prefix
 *
 * The signing key is the one configured for the URL's exact hostname, and the prefix must name a
 * folder `isSignableFolderPath` accepts, written as the URL parser reads it (no dot segments, query
 * or fragment).
 *
 * @param baseUrl
 * @returns Query string (URLPrefix, Expires, KeyName, Signature) or '' if no signing key or the
 *   prefix is not one that may be signed.
 */
export function getSignedCDNQuery(ctx: Context, baseUrl: string) {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return '';
  }
  // TODO not getting types well here
  const signingInfo = Object.entries(
    (ctx.$config.api.privateCDNSigningInfo ?? {}) as Record<
      string,
      { keyName: string; key: string }
    >,
  )
    .filter(([host]) => host.toLowerCase() === url.hostname)
    .map(([, value]) => value);

  if (signingInfo.length === 0) return '';
  if (signingInfo.length > 1) console.warn('Multiple signing keys found for', baseUrl);

  const rawPath = baseUrl.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '');
  if (rawPath !== url.pathname) return '';
  const folders = rawPath.slice(1).replace(/\/$/, '');
  if (!isSignableFolderPath(folders === '' ? [] : folders.split('/'))) return '';

  // TODO memcache this?
  const expires = Math.floor(Date.now() / 1000) + 60 * 60 * 24;
  const encodedUrlPrefix = Buffer.from(baseUrl).toString('base64url');
  const policy = `URLPrefix=${encodedUrlPrefix}&Expires=${expires}&KeyName=${signingInfo[0].keyName}`;
  const keyBuffer = Buffer.from(signingInfo[0].key, 'base64');
  const digest = createHmac('sha1', keyBuffer).update(policy).digest('base64');
  const signature = Buffer.from(digest, 'base64').toString('base64url');
  return `${policy}&Signature=${signature}`;
}

/**
 * How many signed queries one server instance keeps, and for how long (a signature lasts 24h).
 * @internal Exported for tests.
 */
export const SIGNED_QUERY_CACHE_MAX = 10_000;
const SIGNED_QUERY_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

/**
 * A bounded cache of signed CDN queries, keyed by the URL prefix each one signs. When it is full,
 * the entry used longest ago makes room. A cache that refused new entries instead (node-cache's
 * `maxKeys` throws ECACHEFULL) failed every response reaching a work it hadn't signed yet, once
 * one instance had signed its limit of works.
 * @internal Exported for tests.
 */
export function createSignedQueryCache(
  max = SIGNED_QUERY_CACHE_MAX,
  ttlMs = SIGNED_QUERY_CACHE_TTL_MS,
) {
  // At least one entry: with none, making room for a new entry would never finish.
  const limit = Math.max(1, max);
  const entries = new Map<string, { query: string; expires: number }>();
  return {
    get(key: string): string | undefined {
      const entry = entries.get(key);
      if (!entry) return undefined;
      entries.delete(key);
      if (entry.expires <= Date.now()) return undefined;
      // Re-inserted, so the Map's order stays least recently used first.
      entries.set(key, entry);
      return entry.query;
    },
    set(key: string, query: string): void {
      entries.delete(key);
      while (entries.size >= limit) entries.delete(entries.keys().next().value as string);
      entries.set(key, { query, expires: Date.now() + ttlMs });
    },
    get size() {
      return entries.size;
    },
  };
}

const cache = createSignedQueryCache();

/**
 * Will automatically sign urls for known private CDNs, for a `cdn_key` that names a folder
 * private signing may sign (`isSignableCdnKey`); any other key gets unsigned links.
 * Normalizes CDN base with a trailing slash so lookups match `privateCdnUrls()`
 * and path joins do not drop the slash before `cdn_key`.
 *
 * @param host
 * @param thumbnail
 * @param social
 * @returns
 */
export function signPrivateUrls(ctx: Context, host: HostSpec, thumbnail: string, social: string) {
  const cdn = ensureTrailingSlash(host.cdn);
  const { key } = host;
  const cdnBaseUrl = `${cdn}${key.replace(/\./g, '/')}/`;
  const normalizedHost = { ...host, cdn };

  const unsigned = { host: normalizedHost, thumbnail, social, config: `${cdnBaseUrl}config.json` };
  if (!isSignableCdnKey(key)) return unsigned;

  let query = cache.get(cdnBaseUrl);
  if (query === undefined) {
    if (!ctx.privateCdnUrls().has(cdn)) return unsigned;

    query = getSignedCDNQuery(ctx, cdnBaseUrl);
    if (!query) return unsigned;
    cache.set(cdnBaseUrl, query);
  }

  return {
    host: { cdn, key, query } as HostSpec,
    thumbnail: `${thumbnail}?${query}`,
    social: `${social}?${query}`,
    config: `${cdnBaseUrl}config.json?${query}`,
  };
}

/**
 * The signed query for every asset of a submission on the private CDN: one URL-prefix
 * signature over `<private cdn>/sub/<submissionId>/`, as `signCdnHost` signs a work version's
 * `cdn_key` folder. '' when the private CDN has no signing key.
 */
export function signSubmissionAssets(ctx: Context, submissionId: string): string {
  const prvCdn = ctx.$config.api.knownBucketInfoMap.prv.cdn;
  if (!prvCdn) return '';
  const baseUrl = `${ensureTrailingSlash(prvCdn)}sub/${submissionId}/`;
  const cached = cache.get(baseUrl);
  if (cached !== undefined) return cached;
  const query = getSignedCDNQuery(ctx, baseUrl);
  cache.set(baseUrl, query);
  return query;
}

export function signCdnHost(ctx: Context, host: HostSpec): HostSpec {
  const cdn = ensureTrailingSlash(host.cdn);
  if (!ctx.privateCdnUrls().has(cdn) || !isSignableCdnKey(host.key)) {
    return host;
  }
  const baseUrl = `${cdn}${host.key.replace(/\./g, '/')}/`;
  const query = getSignedCDNQuery(ctx, baseUrl);
  return query ? { ...host, query } : host;
}
