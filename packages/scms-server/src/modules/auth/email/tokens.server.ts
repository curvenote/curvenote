import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

/**
 * Sealed sign-in links (AES-256-GCM). A link's contents can't be read or forged without the key, so an address never appears in a
 * URL or a log.
 *
 * The key is derived from `api.authCookieSecret`, the secret that already signs the session
 * cookie, so email sign-in needs no secret of its own. Rotating that secret signs everyone out,
 * and voids open links with it.
 */

const IV_BYTES = 12;
const TAG_BYTES = 16;

/** A link and its code work once, for 15 minutes. */
export const SIGN_IN_MAX_AGE_MS = 15 * 60 * 1000;

function keyFrom(secret: string) {
  if (!secret) throw new Error('Email sign-in needs api.authCookieSecret');
  return Buffer.from(hkdfSync('sha256', secret, '', 'scms-email-sign-in-link', 32));
}

export function seal(payload: object, secret: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

export function open(token: string, secret: string): Record<string, unknown> | null {
  const key = keyFrom(secret);
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length <= IV_BYTES + TAG_BYTES) return null;
    const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, IV_BYTES));
    decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    const payload = Buffer.concat([
      decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)),
      decipher.final(),
    ]);
    const parsed: unknown = JSON.parse(payload.toString('utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/**
 * A six-digit code's hash, keyed with a key derived from `api.authCookieSecret`. A plain hash of
 * a code has only a million possible inputs, so a leaked row could be reversed in moments; this
 * one can't be checked without the key.
 */
export function codeHmac(value: string, secret: string) {
  if (!secret) throw new Error('Email sign-in needs api.authCookieSecret');
  const key = hkdfSync('sha256', secret, '', 'scms-email-sign-in-code', 32);
  return createHmac('sha256', Buffer.from(key)).update(value).digest('hex');
}
export const newNonce = () => randomBytes(24).toString('base64url');

/** Compares two hex digests in constant time. */
export function sameHash(a: string, b: string) {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}

export type LinkClaims = { email: string; nonce: string; issuedAt: number; returnTo?: string };

export type TokenResult =
  { ok: true; claims: LinkClaims } | { ok: false; reason: 'invalid' | 'expired' };

const isEmail = (e: unknown): e is string => typeof e === 'string' && /^[^\s@]+@[^\s@]+$/.test(e);

export function createLinkToken(claims: LinkClaims, secret: string) {
  return seal(
    { p: 'scms-sign-in', e: claims.email, n: claims.nonce, t: claims.issuedAt, r: claims.returnTo },
    secret,
  );
}

export function readLinkToken(token: string, secret: string, now = Date.now()): TokenResult {
  const p = open(token, secret);
  if (!p || p.p !== 'scms-sign-in' || !isEmail(p.e) || typeof p.n !== 'string') {
    return { ok: false, reason: 'invalid' };
  }
  const issuedAt = Number(p.t);
  if (!Number.isFinite(issuedAt)) return { ok: false, reason: 'invalid' };
  if (now - issuedAt > SIGN_IN_MAX_AGE_MS) return { ok: false, reason: 'expired' };
  return {
    ok: true,
    claims: {
      email: p.e,
      nonce: p.n,
      issuedAt,
      returnTo: typeof p.r === 'string' ? p.r : undefined,
    },
  };
}
