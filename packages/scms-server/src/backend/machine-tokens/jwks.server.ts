/**
 * The public verification keys of job and cron tokens as a JWK set, for verifiers
 * outside the SCMS: `GET /.well-known/jwks.json`, listed only while
 * `api.machineTokens.publishJwks` is `true`. The same page lists the peer signing keys.
 *
 * Each key is built from its PEM with `node:crypto` (`createPublicKey(...).export({ format: 'jwk'
 * })`) and only its public members are copied, so the set never holds a private member, and the
 * queue stamp secret (HS256, verified by the SCMS alone) is never in it.
 */
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { error405 } from '@curvenote/scms-core/server';
import type { PublicJwk } from '@curvenote/scms-peer';
import { publicPeerJwks, readSigningKeys } from '../peer/keys.server.js';
import { loadMachineTokenKeys } from './keys.server.js';

export type MachineTokenJwk = {
  kty: 'OKP';
  crv: 'Ed25519';
  x: string;
  kid: string;
  alg: 'EdDSA';
  use: 'sig';
};

/** How long a verifier may cache the set: rotation stage 1 waits at least this long. */
export const JWKS_MAX_AGE_SECONDS = 300;

type MachineTokensBlock = {
  kid?: unknown;
  privateKeyPem?: unknown;
  previousPublicKeys?: unknown;
  publishJwks?: unknown;
};

function machineTokensBlock(config: AppConfig): MachineTokensBlock | undefined {
  const api = (config as { api?: Record<string, unknown> } | undefined)?.api;
  const block = api?.machineTokens;
  return block && typeof block === 'object' ? (block as MachineTokensBlock) : undefined;
}

function jwkOf(kid: string, x: string): MachineTokenJwk {
  return { kty: 'OKP', crv: 'Ed25519', x, kid, alg: 'EdDSA', use: 'sig' };
}

function xOf(publicKey: ReturnType<typeof createPublicKey>): string {
  const { x } = publicKey.export({ format: 'jwk' }) as { x?: unknown };
  if (typeof x !== 'string') throw new Error('Not an Ed25519 public key');
  return x;
}

/**
 * Current key first, then `previousPublicKeys` in config order. The config is checked with
 * `loadMachineTokenKeys` first (so an invalid block throws its config error, naming paths only).
 * Throws when `api.machineTokens` is absent.
 */
export async function publicJwks(config: AppConfig): Promise<{ keys: MachineTokenJwk[] }> {
  const keys = await loadMachineTokenKeys(config);
  const block = machineTokensBlock(config);
  if (!keys || !block) throw new Error('Scoped machine tokens are not configured');
  const current = jwkOf(
    keys.kid,
    xOf(createPublicKey(createPrivateKey(block.privateKeyPem as string))),
  );
  const previous = Array.isArray(block.previousPublicKeys) ? block.previousPublicKeys : [];
  return {
    keys: [
      current,
      ...previous.map((entry: { kid: string; publicKeyPem: string }) =>
        jwkOf(entry.kid, xOf(createPublicKey(entry.publicKeyPem))),
      ),
    ],
  };
}

async function publishedKeys(config: AppConfig): Promise<PublicJwk[]> {
  const machineKeys =
    machineTokensBlock(config)?.publishJwks === true ? (await publicJwks(config)).keys : [];
  const keys = [...machineKeys, ...publicPeerJwks(readSigningKeys(config)).keys];
  if (new Set(keys.map((key) => key.kid)).size !== keys.length) {
    throw new Error('A kid is in both api.machineTokens and api.signingKeys');
  }
  return keys;
}

/**
 * The whole HTTP answer, so the route stays a one-liner. GET or HEAD only (else 405).
 * The set holds the machine token keys while `publishJwks` is `true`, then the peer signing keys
 * (`api.signingKeys`); with neither, 404 with an empty body, as before the route existed.
 * Otherwise 200, `Content-Type: application/json`, `Cache-Control: public, max-age=300`, no CORS
 * header (verifiers are servers). An invalid key block, or a kid in both, is a bare 500; its
 * config error (paths only) is logged.
 */
export async function jwksResponse(request: Request, config: AppConfig): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return error405();
  let keys: PublicJwk[];
  try {
    keys = await publishedKeys(config);
  } catch (err) {
    console.error('[jwks] cannot publish the signing keys', {
      error: err instanceof Error ? err.message : 'unknown',
    });
    return new Response(null, { status: 500 });
  }
  if (keys.length === 0) {
    return new Response(null, { status: 404 });
  }
  const body = JSON.stringify({ keys });
  return new Response(request.method === 'HEAD' ? null : body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': `public, max-age=${JWKS_MAX_AGE_SECONDS}`,
    },
  });
}
