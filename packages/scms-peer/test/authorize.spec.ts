import { expect, test } from 'bun:test';
import { authorizeRequest, createSignedRequest } from '../src/authorize.js';
import { createManualClock } from '../src/clock.js';
import { createMemoryPeerStore, createSequentialIds } from '../src/memory/index.js';
import { createFakeKeyPair, createFakeVerifier, forgeToken } from '../src/memory/keys.js';
import type { PeerStatus } from '../src/peers.js';
import { jwksResponse, sha256Hex, type PeerClaims, type Transport } from '../src/token.js';

const A = 'https://a.example';
const B = 'https://b.example';
const URL_B = `${B}/v1/peer/submission-receiver/submissions`;
const integration = 'submission-sender';

function setup(status: PeerStatus = 'ACTIVE', rows?: { integration: string; origin: string }[]) {
  const clock = createManualClock(1_000_000);
  const keysA = createFakeKeyPair(A);
  let jwksFetches = 0;
  const transport: Transport = async () => {
    jwksFetches += 1;
    return jwksResponse(keysA.jwks);
  };
  const ids = createSequentialIds();
  const contextA = {
    origin: A,
    keys: keysA,
    verifier: createFakeVerifier(transport),
    peers: createMemoryPeerStore([]),
    clock,
    transport,
    newId: ids,
  };
  const contextB = {
    origin: B,
    keys: createFakeKeyPair(B),
    verifier: createFakeVerifier(transport),
    peers: createMemoryPeerStore(
      rows ? rows.map((r) => ({ ...r, status })) : [{ integration, origin: A, status }],
    ),
    clock,
    transport,
    newId: ids,
  };
  return { clock, contextA, contextB, fetches: () => jwksFetches };
}

const send = (s: ReturnType<typeof setup>, body = '{"x":1}') =>
  createSignedRequest(URL_B, body, { context: s.contextA, audience: B });

test('a signed request from an ACTIVE peer is authorized with its body', async () => {
  const s = setup();
  const request = await send(s);
  const result = await authorizeRequest(request, { context: s.contextB, integration });
  expect(result.ok).toBe(true);
  if (result.ok) {
    expect(result.body).toBe('{"x":1}');
    expect(result.peer.origin).toBe(A);
  }
});

test('an INACTIVE peer is refused with 403 peer-not-active', async () => {
  const s = setup('INACTIVE');
  const request = await send(s);
  const result = await authorizeRequest(request, { context: s.contextB, integration });
  expect(result).toEqual({
    ok: false,
    status: 403,
    reason: 'peer-not-active',
  });
});

test('an issuer with no row is refused with 403 unknown-peer', async () => {
  const s = setup('ACTIVE', []);
  const request = await send(s);
  const result = await authorizeRequest(request, { context: s.contextB, integration });
  expect(result).toEqual({
    ok: false,
    status: 403,
    reason: 'unknown-peer',
  });
});

test('a row for another integration is refused with 403 unknown-peer', async () => {
  const s = setup('ACTIVE', [{ integration: 'other', origin: A }]);
  const request = await send(s);
  const result = await authorizeRequest(request, { context: s.contextB, integration });
  expect(result).toEqual({
    ok: false,
    status: 403,
    reason: 'unknown-peer',
  });
});

test('a body changed after signing is refused with 401 body-mismatch', async () => {
  const s = setup();
  const signed = await send(s);
  const tampered = new Request(URL_B, { method: 'POST', headers: signed.headers, body: '{"x":2}' });
  const result = await authorizeRequest(tampered, { context: s.contextB, integration });
  expect(result).toEqual({
    ok: false,
    status: 401,
    reason: 'body-mismatch',
  });
});

test('the same request twice is refused with 401 replayed', async () => {
  const s = setup();
  const signed = await send(s);
  await authorizeRequest(signed.clone(), { context: s.contextB, integration });
  const result = await authorizeRequest(signed, { context: s.contextB, integration });
  expect(result).toEqual({
    ok: false,
    status: 401,
    reason: 'replayed',
  });
});

test('a token expired by more than the tolerance is refused with 401 expired', async () => {
  const s = setup();
  const signed = await send(s);
  s.clock.advance(361_000);
  const result = await authorizeRequest(signed, { context: s.contextB, integration });
  expect(result).toEqual({
    ok: false,
    status: 401,
    reason: 'expired',
  });
});

test('a request for another audience is refused with 401 wrong-audience', async () => {
  const s = setup();
  const request = await createSignedRequest(URL_B, '{}', {
    context: s.contextA,
    audience: 'https://c.example',
  });
  const result = await authorizeRequest(request, { context: s.contextB, integration });
  expect(result).toEqual({
    ok: false,
    status: 401,
    reason: 'wrong-audience',
  });
});

test('a request without a token is refused with 401 missing-token', async () => {
  const s = setup();
  const request = new Request(URL_B, { method: 'POST', body: '{}' });
  const result = await authorizeRequest(request, { context: s.contextB, integration });
  expect(result).toEqual({
    ok: false,
    status: 401,
    reason: 'missing-token',
  });
});

test('a forged token is refused with 401 bad-signature', async () => {
  const s = setup();
  const signed = await send(s);
  const token = forgeToken(signed.headers.get('authorization')!.replace('Bearer ', ''));
  const forged = new Request(URL_B, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: '{"x":1}',
  });
  const result = await authorizeRequest(forged, { context: s.contextB, integration });
  expect(result).toEqual({
    ok: false,
    status: 401,
    reason: 'bad-signature',
  });
});

test('the verifier fetches an issuer JWKS once', async () => {
  const s = setup();
  const first = await send(s);
  await authorizeRequest(first, { context: s.contextB, integration });
  const second = await send(s);
  await authorizeRequest(second, { context: s.contextB, integration });
  expect(s.fetches()).toBe(1);
});

test('an issuer with no row causes no JWKS fetch', async () => {
  const s = setup('ACTIVE', []);
  const request = await send(s);
  await authorizeRequest(request, { context: s.contextB, integration });
  expect(s.fetches()).toBe(0);
});

test('an INACTIVE peer with a forged token is refused with 401 bad-signature, before its status', async () => {
  const s = setup('INACTIVE');
  const signed = await send(s);
  const token = forgeToken(signed.headers.get('authorization')!.replace('Bearer ', ''));
  const forged = new Request(URL_B, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: '{"x":1}',
  });
  const result = await authorizeRequest(forged, { context: s.contextB, integration });
  expect(result).toEqual({ ok: false, status: 401, reason: 'bad-signature' });
});

test('a JWKS fetch that throws is refused with 401 bad-signature', async () => {
  const s = setup();
  const failing = {
    ...s.contextB,
    verifier: createFakeVerifier(async () => {
      throw new Error('offline');
    }),
  };
  const request = await send(s);
  const result = await authorizeRequest(request, { context: failing, integration });
  expect(result).toEqual({
    ok: false,
    status: 401,
    reason: 'bad-signature',
  });
});

test('two contexts sharing one id source sign the same jti sequence on replay', async () => {
  const first = setup();
  const second = setup();
  const one = await send(first);
  const two = await send(second);
  expect(one.headers.get('authorization')).toBe(two.headers.get('authorization'));
});

test('claims are read through the verifier, so any token format the verifier knows passes', async () => {
  const s = setup();
  const bodyHash = await sha256Hex('{}');
  const claims: PeerClaims = {
    iss: A,
    aud: B,
    exp: s.clock.now() / 1000 + 60,
    jti: 'jti_opaque',
    body_sha256: bodyHash,
    htm: 'POST',
    htu: URL_B,
  };
  const verifier = {
    readClaims: (token: string) => (token === 'opaque' ? claims : null),
    verify: async (token: string) => (token === 'opaque' ? claims : null),
  };
  const request = new Request(URL_B, {
    method: 'POST',
    headers: { authorization: 'Bearer opaque' },
    body: '{}',
  });
  const result = await authorizeRequest(request, {
    context: { ...s.contextB, verifier },
    integration,
  });
  expect(result).toMatchObject({ ok: true, body: '{}' });
});

const claimsFor = (s: ReturnType<typeof setup>, extra: Partial<PeerClaims> = {}): PeerClaims => ({
  iss: A,
  aud: B,
  exp: s.clock.now() / 1000 + 300,
  jti: 'jti_custom',
  body_sha256: '',
  htm: 'POST',
  htu: URL_B,
  ...extra,
});

async function signedWith(
  s: ReturnType<typeof setup>,
  extra: Partial<PeerClaims>,
  request: { url?: string; headers?: Record<string, string> } = {},
) {
  const body = '{}';
  const bodyHash = await sha256Hex(body);
  const token = await s.contextA.keys.signer.sign(
    claimsFor(s, { body_sha256: bodyHash, ...extra }),
  );
  return new Request(request.url ?? URL_B, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, ...request.headers },
    body,
  });
}

const authorize = (s: ReturnType<typeof setup>, request: Request) =>
  authorizeRequest(request, { context: s.contextB, integration });

const wrongRequest = { ok: false, status: 401, reason: 'wrong-request' };

test('a note for another path is a wrong request', async () => {
  const s = setup();
  const request = await signedWith(s, { htu: `${B}/v1/peer/submission-receiver/status` });
  const result = await authorize(s, request);
  expect(result).toEqual(wrongRequest);
});

test('a request with a query is a wrong request, since the note does not sign it', async () => {
  const s = setup();
  const request = await signedWith(s, {}, { url: `${URL_B}?site=another-site` });
  const result = await authorize(s, request);
  expect(result).toEqual(wrongRequest);
});

test('a note signed for GET sent as POST is a wrong request', async () => {
  const s = setup();
  const request = await signedWith(s, { htm: 'GET' });
  const result = await authorize(s, request);
  expect(result).toEqual(wrongRequest);
});

test('the URL is compared on the receiver origin, not the request host', async () => {
  const s = setup();
  const request = await signedWith(
    s,
    { htu: `${B}/v1/peer/submission-receiver/ping` },
    { url: 'http://internal:3000/v1/peer/submission-receiver/ping' },
  );
  const result = await authorize(s, request);
  expect(result).toMatchObject({ ok: true });
});

test('an idempotency key that differs from the signed one is a wrong request', async () => {
  const s = setup();
  const request = await signedWith(
    s,
    { idempotency_key: 'one' },
    { headers: { 'Idempotency-Key': 'two' } },
  );
  const result = await authorize(s, request);
  expect(result).toEqual(wrongRequest);
});

test('an idempotency key header the note does not carry is a wrong request', async () => {
  const s = setup();
  const request = await signedWith(s, {}, { headers: { 'Idempotency-Key': 'two' } });
  const result = await authorize(s, request);
  expect(result).toEqual(wrongRequest);
});

test('a signed idempotency key the request does not carry is a wrong request', async () => {
  const s = setup();
  const request = await signedWith(s, { idempotency_key: 'one' });
  const result = await authorize(s, request);
  expect(result).toEqual(wrongRequest);
});

test('createSignedRequest signs the Idempotency-Key header', async () => {
  const s = setup();
  const request = await createSignedRequest(URL_B, '{}', {
    context: s.contextA,
    audience: B,
    headers: { 'Idempotency-Key': 'key-1' },
  });
  const result = await authorize(s, request);
  expect(result).toMatchObject({ ok: true });
});

test('a sender clock 60 s ahead is accepted, 61 s is refused', async () => {
  const s = setup();
  const ahead = await signedWith(s, { exp: s.clock.now() / 1000 + 360 });
  const accepted = await authorize(s, ahead);
  expect(accepted).toMatchObject({ ok: true });
  const tooFar = await signedWith(s, { exp: s.clock.now() / 1000 + 361, jti: 'jti_two' });
  const result = await authorize(s, tooFar);
  expect(result).toEqual({
    ok: false,
    status: 401,
    reason: 'expiry-too-far',
  });
});

test('a note expired by 59 s is accepted, by 60 s is refused', async () => {
  const s = setup();
  const late = await signedWith(s, { exp: s.clock.now() / 1000 - 59 });
  const accepted = await authorize(s, late);
  expect(accepted).toMatchObject({ ok: true });
  const expired = await signedWith(s, { exp: s.clock.now() / 1000 - 60, jti: 'jti_two' });
  const result = await authorize(s, expired);
  expect(result).toEqual({ ok: false, status: 401, reason: 'expired' });
});

test('bearer is read whatever its case', async () => {
  const s = setup();
  const signed = await send(s);
  const token = signed.headers.get('authorization')!.replace('Bearer ', '');
  const request = new Request(URL_B, {
    method: 'POST',
    headers: { authorization: `bearer ${token}` },
    body: '{"x":1}',
  });
  const result = await authorize(s, request);
  expect(result).toMatchObject({ ok: true });
});

test('the replay record outlives the token by the tolerance', async () => {
  const s = setup();
  const claimed: number[] = [];
  const peers = {
    ...s.contextB.peers,
    find: s.contextB.peers.find.bind(s.contextB.peers),
    claimJti: async (issuer: string, jti: string, expiresAt: number) => {
      claimed.push(expiresAt);
      return true;
    },
  };
  const exp = s.clock.now() / 1000 + 300;
  const request = await signedWith(s, { exp });
  await authorizeRequest(request, { context: { ...s.contextB, peers }, integration });
  expect(claimed).toEqual([exp + 60]);
});
