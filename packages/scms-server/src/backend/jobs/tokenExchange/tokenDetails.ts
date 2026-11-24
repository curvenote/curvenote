/**
 * `Job.token_details`: what a dispatch for exchange stores on the job, and what an
 * exchange reads back. `ver` is the job's `token_version` at dispatch: a bump since (the reaper, a
 * redispatch, a revocation) refuses the exchange until a new dispatch writes the column again.
 *
 * `nonce_sha256` is the SHA-256 (hex) of a random nonce made for this dispatch
 * and published with the job (`tokenExchangeNonce`). The exchange asks for the nonce itself, so a
 * listed worker cannot be steered, by a message it did not get from the SCMS, into exchanging for
 * an active job it was not dispatched: knowing the job id is not enough. Only the hash is stored.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { AuthorizationDetail } from '@curvenote/scms-core';
import { isJobTokenDetails } from '../../machine-tokens/details.js';

export type StoredTokenDetails = {
  ver: number;
  authorization_details: AuthorizationDetail[];
  nonce_sha256: string;
};

const SHA256_HEX = /^[0-9a-f]{64}$/;
/** A nonce longer than this is not one the SCMS made (32 bytes base64url is 43 characters). */
const MAX_NONCE_LENGTH = 256;

/** A new random dispatch nonce: 32 bytes, base64url (43 characters). */
export function newExchangeNonce(): string {
  return randomBytes(32).toString('base64url');
}

/** The SHA-256 of a nonce, hex: what `token_details.nonce_sha256` holds. */
export function exchangeNonceHash(nonce: string): string {
  return createHash('sha256').update(nonce, 'utf8').digest('hex');
}

/**
 * Whether `given` is the nonce whose hash is `storedSha256`: a non-empty string, compared by its
 * hash in constant time (`timingSafeEqual`). Never throws.
 */
export function exchangeNonceMatches(storedSha256: string, given: unknown): boolean {
  if (typeof given !== 'string' || given.length === 0 || given.length > MAX_NONCE_LENGTH) {
    return false;
  }
  if (!SHA256_HEX.test(storedSha256)) return false;
  const expected = Buffer.from(storedSha256, 'hex');
  const actual = createHash('sha256').update(given, 'utf8').digest();
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/**
 * The stored value when it is `{ ver, authorization_details, nonce_sha256 }` with valid job token
 * details and a SHA-256 hex nonce hash; else null.
 */
export function readStoredTokenDetails(value: unknown): StoredTokenDetails | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { ver, authorization_details, nonce_sha256 } = value as Record<string, unknown>;
  if (typeof ver !== 'number' || !Number.isInteger(ver) || ver < 1) return null;
  if (!isJobTokenDetails(authorization_details) || authorization_details.length === 0) return null;
  if (typeof nonce_sha256 !== 'string' || !SHA256_HEX.test(nonce_sha256)) return null;
  return { ver, authorization_details, nonce_sha256 };
}
