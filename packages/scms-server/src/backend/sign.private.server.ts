import type { HostSpec } from '@curvenote/common';
import { ensureTrailingSlash } from '@curvenote/scms-core/server';
import { createHmac } from 'crypto';
import jwt from 'jsonwebtoken';
import type { DBO as SiteDBO } from './loaders/sites/get.server.js';
import NodeCache from 'node-cache';
import type { Context } from './context.server.js';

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
 * @param baseUrl
 * @returns Query string (URLPrefix, Expires, KeyName, Signature) or '' if no signing key.
 */
export function getSignedCDNQuery(ctx: Context, baseUrl: string) {
  // TODO not getting types well here
  const signingInfo = Object.entries(
    ctx.$config.api.privateCDNSigningInfo as Record<string, { keyName: string; key: string }>,
  )
    .filter(([key]) => baseUrl.includes(key))
    .map(([, value]) => value);

  if (signingInfo.length === 0) return '';
  if (signingInfo.length > 1) console.warn('Multiple signing keys found for', baseUrl);

  // TODO memcache this?
  const expires = Math.floor(Date.now() / 1000) + 60 * 60 * 24;
  const encodedUrlPrefix = Buffer.from(baseUrl).toString('base64url');
  const policy = `URLPrefix=${encodedUrlPrefix}&Expires=${expires}&KeyName=${signingInfo[0].keyName}`;
  const keyBuffer = Buffer.from(signingInfo[0].key, 'base64');
  const digest = createHmac('sha1', keyBuffer).update(policy).digest('base64');
  const signature = Buffer.from(digest, 'base64').toString('base64url');
  return `${policy}&Signature=${signature}`;
}

const cache = new NodeCache({ stdTTL: 60 * 60 * 12, checkperiod: 60, maxKeys: 1000 });

/**
 * Will automatically sign urls for known private CDNs.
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

  let query;
  if (cache.has(cdnBaseUrl)) {
    query = cache.get(cdnBaseUrl);
  } else {
    if (!ctx.privateCdnUrls().has(cdn))
      return { host: normalizedHost, thumbnail, social, config: `${cdnBaseUrl}config.json` };

    query = getSignedCDNQuery(ctx, cdnBaseUrl);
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
  const cached = cache.get<string>(baseUrl);
  if (cached !== undefined) return cached;
  const query = getSignedCDNQuery(ctx, baseUrl);
  cache.set(baseUrl, query);
  return query;
}

export function signCdnHost(ctx: Context, host: HostSpec): HostSpec {
  const cdn = ensureTrailingSlash(host.cdn);
  if (!ctx.privateCdnUrls().has(cdn)) {
    return host;
  }
  const baseUrl = `${cdn}${host.key.replace(/\./g, '/')}/`;
  return { ...host, query: getSignedCDNQuery(ctx, baseUrl) };
}
