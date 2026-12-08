import { z } from 'zod';
import { parseWith, type Parsed } from './parsed.js';
import type { PeerRow } from './peers.js';

export const PEER_TOKEN_TYPE = 'scms-peer+jwt';

export type PeerClaims = {
  iss: string;
  aud: string;
  exp: number;
  jti: string;
  body_sha256: string;
  htm: string;
  htu: string;
  idempotency_key?: string;
};

const peerClaimsSchema = z.object({
  iss: z.string(),
  aud: z.string(),
  exp: z.number(),
  jti: z.string(),
  body_sha256: z.string(),
  htm: z.string(),
  htu: z.string(),
  idempotency_key: z.string().optional(),
});

export function parsePeerClaims(value: unknown): Parsed<PeerClaims> {
  return parseWith(peerClaimsSchema, value);
}

export type PublicJwk = {
  kid: string;
  kty: 'OKP';
  crv: 'Ed25519';
  x: string;
  alg?: 'EdDSA';
  use?: 'sig';
};
export type Jwks = { keys: PublicJwk[] };
export type Signer = { sign(claims: PeerClaims): Promise<string> };
export type KeyPair = { signer: Signer; jwks: Jwks };
export type Verifier = {
  readClaims(token: string): PeerClaims | null;
  verify(token: string, peer: PeerRow): Promise<PeerClaims | null>;
};
export type Transport = (request: Request) => Promise<Response>;

export function bearerToken(headers: Headers): string {
  const header = headers.get('authorization') ?? '';
  return /^bearer /i.test(header) ? header.slice('Bearer '.length) : '';
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const KEY_PAGE_MAX_AGE_MS = 600_000;

export const KEY_PAGE_COOLDOWN_MS = 60_000;

export function jwksResponse(jwks: Jwks): Response {
  return new Response(JSON.stringify(jwks), { headers: { 'content-type': 'application/json' } });
}
