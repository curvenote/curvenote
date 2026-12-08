import type { PeerIntegration } from './contract.js';
import type { PeerContext, PeerRow } from './peers.js';
import { bearerToken, sha256Hex } from './token.js';

const TOKEN_LIFETIME_SECONDS = 300;
const CLOCK_TOLERANCE_SECONDS = 60;
const IDEMPOTENCY_HEADER = 'Idempotency-Key';

export type SignOptions = {
  context: PeerContext;
  audience: string;
  headers?: Record<string, string>;
};

export const AUTH_FAILURES = [
  'missing-token',
  'bad-signature',
  'wrong-audience',
  'expired',
  'expiry-too-far',
  'replayed',
  'body-mismatch',
  'wrong-request',
  'unknown-peer',
  'peer-not-active',
] as const;

export type AuthFailure = (typeof AUTH_FAILURES)[number];

export type Authorized =
  { ok: true; peer: PeerRow; body: string } | { ok: false; status: 401 | 403; reason: AuthFailure };

type AuthorizeOptions = { context: PeerContext; integration: PeerIntegration };

const UNTRUSTED_CALLER: readonly AuthFailure[] = ['unknown-peer', 'bad-signature'];

type Refusal = { status: 401 | 403; reason: AuthFailure };

export type CallerRefusal = { status: 401 | 403; reason: AuthFailure | 'not-trusted' };

export function refusalForCaller(refusal: Refusal): CallerRefusal {
  if (UNTRUSTED_CALLER.includes(refusal.reason)) {
    return { status: 401, reason: 'not-trusted' };
  }
  return refusal;
}

function seconds(context: PeerContext): number {
  return Math.floor(context.clock.now() / 1000);
}

function requestTarget(url: string): string {
  const { origin, pathname } = new URL(url);
  return `${origin}${pathname}`;
}

function refuse(status: 401 | 403, reason: AuthFailure): Authorized {
  return { ok: false, status, reason };
}

export async function createSignedRequest(
  url: string,
  body: string,
  options: SignOptions,
): Promise<Request> {
  const { context, audience, headers } = options;
  const bodyHash = await sha256Hex(body);
  const idempotencyKey = new Headers(headers).get(IDEMPOTENCY_HEADER);
  const token = await context.keys.signer.sign({
    iss: context.origin,
    aud: audience,
    exp: seconds(context) + TOKEN_LIFETIME_SECONDS,
    jti: context.newId('jti'),
    body_sha256: bodyHash,
    htm: 'POST',
    htu: requestTarget(url),
    ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
  });
  return new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers, authorization: `Bearer ${token}` },
    body,
  });
}

export async function authorizeRequest(
  request: Request,
  options: AuthorizeOptions,
): Promise<Authorized> {
  const { context, integration } = options;
  const token = bearerToken(request.headers);
  const claims = token ? context.verifier.readClaims(token) : null;
  if (!claims) {
    return refuse(401, 'missing-token');
  }
  const peer = await context.peers.find(claims.iss, integration);
  if (!peer) {
    return refuse(403, 'unknown-peer');
  }
  const verified = await context.verifier.verify(token, peer);
  if (!verified) {
    return refuse(401, 'bad-signature');
  }
  if (peer.status !== 'ACTIVE') {
    return refuse(403, 'peer-not-active');
  }
  if (verified.aud !== context.origin) {
    return refuse(401, 'wrong-audience');
  }
  const sentKey = request.headers.get(IDEMPOTENCY_HEADER) ?? undefined;
  const url = new URL(request.url);
  const target = `${context.origin}${url.pathname}`;
  if (
    url.search !== '' ||
    request.method !== verified.htm ||
    target !== verified.htu ||
    sentKey !== verified.idempotency_key
  ) {
    return refuse(401, 'wrong-request');
  }
  const now = seconds(context);
  if (verified.exp <= now - CLOCK_TOLERANCE_SECONDS) {
    return refuse(401, 'expired');
  }
  if (verified.exp > now + TOKEN_LIFETIME_SECONDS + CLOCK_TOLERANCE_SECONDS) {
    return refuse(401, 'expiry-too-far');
  }
  const body = await request.text();
  const bodyHash = await sha256Hex(body);
  if (bodyHash !== verified.body_sha256) {
    return refuse(401, 'body-mismatch');
  }
  const fresh = await context.peers.claimJti(
    verified.iss,
    verified.jti,
    verified.exp + CLOCK_TOLERANCE_SECONDS,
  );
  if (!fresh) {
    return refuse(401, 'replayed');
  }
  return { ok: true, peer, body };
}
