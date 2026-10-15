import type { HostSpec } from '@curvenote/common';
import { ensureTrailingSlash } from '@curvenote/scms-core';
import { createHmac } from 'crypto';
import type { DBO as SiteDBO } from './loaders/sites/get.server.js';
import NodeCache from 'node-cache';
import type { Context } from './context.server.js';

export async function getSitePublicKey(
  site: SiteDBO,
  propertyPublicKey: string,
): Promise<string | null> {
  if (site.private) {
    // TODO - keys are shared across sites, need to move to a per-site key by calling back to the
    // origin site to get the public key once we've confirmed the origin against our DB or move to another
    // auth provider
    return propertyPublicKey.replace(/\\n/g, '\n');
  }
  return null;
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

export function signCdnHost(ctx: Context, host: HostSpec): HostSpec {
  const cdn = ensureTrailingSlash(host.cdn);
  if (!ctx.privateCdnUrls().has(cdn)) {
    return host;
  }
  const baseUrl = `${cdn}${host.key.replace(/\./g, '/')}/`;
  return { ...host, query: getSignedCDNQuery(ctx, baseUrl) };
}
