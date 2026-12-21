import type { KnownBuckets } from '../storage/constants.server.js';
import type { KnownBucketInfo } from '../storage/types.js';
import { knownBucketLookup } from '../storage/backend.server.js';
import { commitBucketFor } from '../uploads/commitAccess.server.js';

/** The parts of `api` config the ETL cdn check reads. */
export type EtlCdnConfig = {
  knownBucketInfoMap: Record<KnownBuckets, KnownBucketInfo>;
  etl?: { allowedCdns?: string[] };
};

/** A cdn URL without its trailing slashes, so `…/articles`, `…/articles/` and `…/articles//` match. */
function withoutTrailingSlash(cdn: string): string {
  return cdn.trim().replace(/\/+$/, '');
}

/**
 * True when `cdn` is one of `api.etl.allowedCdns`: external storage roots (the ETL pipeline's
 * extract containers) that the register-work endpoint may attach legacy keys on. Compared with or
 * without a trailing slash; an empty entry matches nothing.
 */
export function isEtlAllowedCdn(allowedCdns: readonly string[] | undefined, cdn: string): boolean {
  const wanted = withoutTrailingSlash(cdn);
  if (!wanted) return false;
  return (allowedCdns ?? []).some(
    (allowed) => typeof allowed === 'string' && withoutTrailingSlash(allowed) === wanted,
  );
}

/**
 * Throws 400 `Unknown cdn` unless the ETL may register a work version on `cdn`: one of
 * `api.etl.allowedCdns`, or else one of the deployment's own CDN buckets (`commitBucketFor`).
 *
 * The allowlist only answers which storage the key lives in. The key's own checks
 * (`assertUserMayAttachLegacyCdnKey`) still run after this, whichever way `cdn` passed.
 */
export function assertEtlMayRegisterOnCdn(api: EtlCdnConfig, cdn: string): void {
  if (isEtlAllowedCdn(api.etl?.allowedCdns, cdn)) return;
  commitBucketFor(knownBucketLookup(api.knownBucketInfoMap), cdn);
}
