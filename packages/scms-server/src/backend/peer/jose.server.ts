import {
  compactVerify,
  createRemoteJWKSet,
  customFetch,
  decodeJwt,
  importJWK,
  SignJWT,
  type FetchImplementation,
} from 'jose';
import {
  JWKS_PATH,
  KEY_PAGE_COOLDOWN_MS,
  KEY_PAGE_MAX_AGE_MS,
  parsePeerClaims,
  PEER_TOKEN_TYPE,
  type PeerClaims,
  type Signer,
  type Verifier,
} from '@curvenote/scms-peer';
import type { SigningKeys } from './keys.server.js';

const KEY_SET_OPTIONS = {
  cacheMaxAge: KEY_PAGE_MAX_AGE_MS,
  cooldownDuration: KEY_PAGE_COOLDOWN_MS,
  timeoutDuration: 5000,
};

type KeySet = ReturnType<typeof createRemoteJWKSet>;

function peerClaims(payload: unknown): PeerClaims | null {
  const parsed = parsePeerClaims(payload);
  if (!parsed.ok) {
    return null;
  }
  return parsed.value;
}

export function createJoseSigner(keys: SigningKeys): Signer {
  return {
    async sign(claims) {
      const current = keys.keys.find((key) => key.kid === keys.current);
      if (!current) {
        throw new Error(`signing key "${keys.current}" is missing`);
      }
      const key = await importJWK(current, 'EdDSA');
      return new SignJWT(claims)
        .setProtectedHeader({ alg: 'EdDSA', typ: PEER_TOKEN_TYPE, kid: current.kid })
        .sign(key);
    },
  };
}

type VerifierOptions = { fetch?: typeof fetch };

export function createJoseVerifier(options: VerifierOptions = {}): Verifier {
  const fetchImpl = options.fetch ?? fetch;
  const noRedirects: FetchImplementation = (url, init) =>
    fetchImpl(url, { ...init, redirect: 'error' });
  const keySets = new Map<string, KeySet>();

  function keySetFor(origin: string): KeySet {
    const existing = keySets.get(origin);
    if (existing) {
      return existing;
    }
    const keySet = createRemoteJWKSet(new URL(JWKS_PATH, origin), {
      ...KEY_SET_OPTIONS,
      [customFetch]: noRedirects,
    });
    keySets.set(origin, keySet);
    return keySet;
  }

  return {
    readClaims(token) {
      try {
        return peerClaims(decodeJwt(token));
      } catch {
        return null;
      }
    },
    async verify(token, peer) {
      try {
        const keySet = keySetFor(peer.origin);
        const { payload, protectedHeader } = await compactVerify(token, keySet, {
          algorithms: ['EdDSA'],
        });
        if (protectedHeader.typ !== PEER_TOKEN_TYPE) {
          return null;
        }
        const claims = peerClaims(JSON.parse(new TextDecoder().decode(payload)));
        if (!claims || claims.iss !== peer.origin) {
          return null;
        }
        return claims;
      } catch {
        return null;
      }
    },
  };
}
