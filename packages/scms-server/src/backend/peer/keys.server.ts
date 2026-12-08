import type { Jwks, PublicJwk } from '@curvenote/scms-peer';
import { z } from 'zod';

export type PrivateEd25519Jwk = PublicJwk & { d: string };

export type SigningKeys = { current: string; keys: PrivateEd25519Jwk[] };

const keyShape = z.object({
  kid: z.string().min(1),
  kty: z.string(),
  crv: z.string(),
  x: z.string(),
  d: z.string().optional(),
});

const signingKeysShape = z.object({
  current: z.string().min(1),
  keys: z.array(z.looseObject(keyShape.shape)).min(1),
});

export function readSigningKeys(config: AppConfig): SigningKeys | null {
  const raw = config.api?.signingKeys;
  if (raw == null) {
    return null;
  }
  const parsed = signingKeysShape.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`api.signingKeys is malformed: ${parsed.error.message}`);
  }
  const { current, keys } = parsed.data;
  const seen = new Set<string>();
  for (const key of keys) {
    if (seen.has(key.kid)) {
      throw new Error(`api.signingKeys: kid "${key.kid}" appears twice`);
    }
    seen.add(key.kid);
    if (key.kty !== 'OKP' || key.crv !== 'Ed25519') {
      throw new Error(`api.signingKeys: key "${key.kid}" is not an Ed25519 key`);
    }
    if (!key.d) {
      throw new Error(`api.signingKeys: key "${key.kid}" has no private key`);
    }
  }
  if (!seen.has(current)) {
    throw new Error(`api.signingKeys: current kid "${current}" is not in signingKeys.keys`);
  }
  return { current, keys: keys as PrivateEd25519Jwk[] };
}

export function publicPeerJwks(keys: SigningKeys | null): Jwks {
  if (!keys) {
    return { keys: [] };
  }
  return {
    keys: keys.keys.map(({ kid, x }) => ({
      kid,
      kty: 'OKP',
      crv: 'Ed25519',
      x,
      alg: 'EdDSA',
      use: 'sig',
    })),
  };
}
