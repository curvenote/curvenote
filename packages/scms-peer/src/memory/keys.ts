import type { Clock } from '../clock.js';
import { JWKS_PATH } from '../contract.js';
import type { Parsed } from '../parsed.js';
import {
  parsePeerClaims,
  KEY_PAGE_COOLDOWN_MS,
  KEY_PAGE_MAX_AGE_MS,
  type Jwks,
  type KeyPair,
  type PeerClaims,
  type Transport,
  type Verifier,
} from '../token.js';

const PREFIX = 'fake';
const FORGED_KID = 'forged';

function encode(claims: PeerClaims): string {
  const bytes = new TextEncoder().encode(JSON.stringify(claims));
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decode(payload: string): unknown {
  const binary = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

function split(token: string): { payload: string; kid: string } | null {
  const [prefix, payload, ...rest] = token.split('.');
  if (prefix !== PREFIX || !payload || rest.length === 0) {
    return null;
  }
  return { payload, kid: rest.join('.') };
}

function readClaims(token: string): PeerClaims | null {
  const parts = split(token);
  if (!parts) {
    return null;
  }
  let parsed: Parsed<PeerClaims>;
  try {
    parsed = parsePeerClaims(decode(parts.payload));
  } catch {
    return null;
  }
  if (!parsed.ok) {
    return null;
  }
  return parsed.value;
}

export function createFakeKeyPair(issuer: string, kid = `fake-${issuer}`): KeyPair {
  return {
    signer: { sign: async (claims) => `${PREFIX}.${encode(claims)}.${kid}` },
    jwks: { keys: [{ kid, kty: 'OKP', crv: 'Ed25519', x: 'fake' }] },
  };
}

export function forgeToken(token: string): string {
  const parts = split(token);
  return parts ? `${PREFIX}.${parts.payload}.${FORGED_KID}` : token;
}

type CachedPage = { jwks: Jwks; fetchedAt: number };

const SYSTEM_CLOCK: Clock = { now: () => Date.now() };

function hasKid(jwks: Jwks, kid: string): boolean {
  return jwks.keys.some((key) => key.kid === kid);
}

export function createFakeVerifier(transport: Transport, clock: Clock = SYSTEM_CLOCK): Verifier {
  const cache = new Map<string, CachedPage>();

  async function fetchKeys(origin: string): Promise<Jwks | null> {
    try {
      const response = await transport(new Request(`${origin}${JWKS_PATH}`));
      if (!response.ok) {
        return null;
      }
      const jwks: Jwks = await response.json();
      cache.set(origin, { jwks, fetchedAt: clock.now() });
      return jwks;
    } catch {
      return null;
    }
  }

  async function keysFor(origin: string, kid: string): Promise<Jwks | null> {
    const cached = cache.get(origin);
    if (!cached) {
      return fetchKeys(origin);
    }
    const age = clock.now() - cached.fetchedAt;
    if (age >= KEY_PAGE_MAX_AGE_MS) {
      return fetchKeys(origin);
    }
    if (!hasKid(cached.jwks, kid) && age >= KEY_PAGE_COOLDOWN_MS) {
      return fetchKeys(origin);
    }
    return cached.jwks;
  }

  return {
    readClaims,
    async verify(token, peer) {
      const claims = readClaims(token);
      const parts = split(token);
      if (!claims || !parts) {
        return null;
      }
      const jwks = await keysFor(peer.origin, parts.kid);
      if (!jwks || !hasKid(jwks, parts.kid)) {
        return null;
      }
      return claims;
    },
  };
}
