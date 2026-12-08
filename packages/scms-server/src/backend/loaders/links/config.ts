/**
 * `api.linkMetadata`: how long a cached row lasts, per status, and who doi.org should contact
 * about our requests. Pure, so tests and callers can read it without the loader's imports.
 */
import { MAX_DOI_LENGTH } from '@curvenote/common';

/**
 * Longest a cache key may be: `doi:` and the longest DOI `normalizeWorkRelationIdentifier` keeps. A
 * key over it can't be queued as a job (`FetchLinkMetadataPayloadSchema`), so it is never created,
 * fetched or stored.
 */
export const LINK_METADATA_KEY_MAX = 'doi:'.length + MAX_DOI_LENGTH;

export type LinkMetadataStatus = 'found' | 'missing' | 'failed';

export type LinkMetadataConfig = {
  /** Minutes a row of each status lasts before it may be fetched again; null never expires. */
  ttlMinutes: Readonly<Record<LinkMetadataStatus, number | null>>;
  /** Sent as `User-Agent: Curvenote-SCMS (mailto:…)`, as Crossref asks of automated clients. */
  contactEmail: string;
  /** Most requests to doi.org a second, across every instance. */
  requestsPerSecond: number;
};

/** The contact doi.org and Crossref see on our requests, unless config names another. */
export const DEFAULT_LINK_METADATA_CONTACT_EMAIL = 'support@curvenote.com';

/**
 * Half of Crossref's polite-pool limit for single-record requests (10 a second), which doi.org
 * passes Crossref DOIs on to, so the rest of our traffic to Crossref has room.
 */
export const DEFAULT_LINK_METADATA_REQUESTS_PER_SECOND = 5;

/**
 * `found` never expires: a DOI's metadata rarely changes. `missing` waits a day, since a DOI can be
 * registered after we first see it; `failed` (a timeout, 429 or 5xx) only ten minutes.
 */
export const DEFAULT_LINK_METADATA_TTL_MINUTES: LinkMetadataConfig['ttlMinutes'] = Object.freeze({
  found: null,
  missing: 24 * 60,
  failed: 10,
});

function minutes(value: unknown, fallback: number | null): number | null {
  if (value === null) return null;
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : fallback;
}

/** `api.linkMetadata` with its defaults. A missing or unusable time falls back to the default. */
export function linkMetadataConfig(config: unknown): LinkMetadataConfig {
  const api = (config as { api?: Record<string, unknown> } | undefined)?.api;
  const block = (api?.linkMetadata ?? {}) as Record<string, unknown>;
  const ttl = (block.ttlMinutes ?? {}) as Record<string, unknown>;
  const defaults = DEFAULT_LINK_METADATA_TTL_MINUTES;
  const contactEmail =
    typeof block.contactEmail === 'string' && block.contactEmail.trim()
      ? block.contactEmail.trim()
      : DEFAULT_LINK_METADATA_CONTACT_EMAIL;
  return {
    ttlMinutes: {
      found: 'found' in ttl ? minutes(ttl.found, defaults.found) : defaults.found,
      missing: 'missing' in ttl ? minutes(ttl.missing, defaults.missing) : defaults.missing,
      failed: 'failed' in ttl ? minutes(ttl.failed, defaults.failed) : defaults.failed,
    },
    contactEmail,
    requestsPerSecond:
      typeof block.requestsPerSecond === 'number' &&
      Number.isInteger(block.requestsPerSecond) &&
      block.requestsPerSecond > 0
        ? block.requestsPerSecond
        : DEFAULT_LINK_METADATA_REQUESTS_PER_SECOND,
  };
}
