import { expect, test } from 'bun:test';
import { createManualClock } from '../src/clock.js';
import { createFakeKeyPair, createFakeVerifier, forgeToken } from '../src/memory/keys.js';
import { createMemoryPeerStore } from '../src/memory/peers.js';
import {
  jwksResponse,
  KEY_PAGE_COOLDOWN_MS,
  KEY_PAGE_MAX_AGE_MS,
  parsePeerClaims,
  sha256Hex,
} from '../src/token.js';

test('sha256Hex of "abc"', async () => {
  const hash = await sha256Hex('abc');
  expect(hash).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('the fake verifier reads a forged token without fetching keys', async () => {
  let fetches = 0;
  const verifier = createFakeVerifier(async () => {
    fetches += 1;
    return new Response('{"keys":[]}');
  });
  const claims = {
    iss: 'https://a.example',
    aud: 'https://b.example',
    exp: 5,
    jti: 'jti_1',
    body_sha256: 'x',
    htm: 'POST',
    htu: 'https://b.example/v1',
  };
  const token = await createFakeKeyPair(claims.iss).signer.sign(claims);
  expect(verifier.readClaims(forgeToken(token))).toEqual(claims);
  expect(verifier.readClaims('nonsense')).toBeNull();
  expect(fetches).toBe(0);
});

test('the same token id from two issuers is claimed by each', async () => {
  const store = createMemoryPeerStore([]);
  const exp = 1000;
  const firstFromA = await store.claimJti('https://a', 'j1', exp);
  const firstFromB = await store.claimJti('https://b', 'j1', exp);
  const againFromA = await store.claimJti('https://a', 'j1', exp);
  const otherFromA = await store.claimJti('https://a', 'j2', exp);
  expect(firstFromA).toBe(true);
  expect(firstFromB).toBe(true);
  expect(againFromA).toBe(false);
  expect(otherFromA).toBe(true);
});

const signedClaims = {
  iss: 'https://a.example',
  aud: 'https://b.example',
  exp: 5,
  jti: 'jti_1',
  body_sha256: 'x',
  htm: 'POST',
  htu: 'https://b.example/v1',
};

test('claims parse with or without an idempotency key', () => {
  expect(parsePeerClaims(signedClaims)).toEqual({ ok: true, value: signedClaims });
  const keyed = { ...signedClaims, idempotency_key: 'k1' };
  expect(parsePeerClaims(keyed)).toEqual({ ok: true, value: keyed });
});

test('claims without the request target or with a numeric idempotency key are refused', () => {
  const { htu: _htu, ...untargeted } = signedClaims;
  expect(parsePeerClaims(untargeted).ok).toBe(false);
  expect(parsePeerClaims({ ...signedClaims, idempotency_key: 7 }).ok).toBe(false);
});

const ISSUER = 'https://a.example';
const issuerRow = { integration: 'submission-sender', origin: ISSUER, status: 'ACTIVE' } as const;

function keyPage(kids: string[]) {
  let fetches = 0;
  let current = kids;
  const transport = async () => {
    fetches += 1;
    return jwksResponse({
      keys: current.map((kid) => createFakeKeyPair(ISSUER, kid).jwks.keys[0]),
    });
  };
  return {
    transport,
    fetches: () => fetches,
    publish: (next: string[]) => {
      current = next;
    },
  };
}

function tokenFrom(kid: string) {
  return createFakeKeyPair(ISSUER, kid).signer.sign(signedClaims);
}

test('the fake verifier keeps a key page for KEY_PAGE_MAX_AGE_MS, then fetches it again', async () => {
  const clock = createManualClock(0);
  const page = keyPage(['k1']);
  const verifier = createFakeVerifier(page.transport, clock);
  const token = await tokenFrom('k1');
  expect(await verifier.verify(token, issuerRow)).toEqual(signedClaims);
  clock.advance(KEY_PAGE_MAX_AGE_MS - 1);
  expect(await verifier.verify(token, issuerRow)).toEqual(signedClaims);
  expect(page.fetches()).toBe(1);
  clock.advance(1);
  expect(await verifier.verify(token, issuerRow)).toEqual(signedClaims);
  expect(page.fetches()).toBe(2);
});

test('an unknown key id fetches the key page again once the cooldown has passed', async () => {
  const clock = createManualClock(0);
  const page = keyPage(['k1']);
  const verifier = createFakeVerifier(page.transport, clock);
  await verifier.verify(await tokenFrom('k1'), issuerRow);
  page.publish(['k1', 'k2']);
  clock.advance(KEY_PAGE_COOLDOWN_MS);
  expect(await verifier.verify(await tokenFrom('k2'), issuerRow)).toEqual(signedClaims);
  expect(page.fetches()).toBe(2);
});

test('an unknown key id within the cooldown is refused without a fetch', async () => {
  const clock = createManualClock(0);
  const page = keyPage(['k1']);
  const verifier = createFakeVerifier(page.transport, clock);
  await verifier.verify(await tokenFrom('k1'), issuerRow);
  page.publish(['k1', 'k2']);
  clock.advance(KEY_PAGE_COOLDOWN_MS - 1);
  expect(await verifier.verify(await tokenFrom('k2'), issuerRow)).toBeNull();
  expect(page.fetches()).toBe(1);
});

test('a fake key pair with a named key id is trusted only when the page lists that id', async () => {
  const token = await tokenFrom('a-2026-12');
  const listed = createFakeVerifier(keyPage(['a-2026-12']).transport);
  const other = createFakeVerifier(keyPage([`fake-${ISSUER}`]).transport);
  expect(await listed.verify(token, issuerRow)).toEqual(signedClaims);
  expect(await other.verify(token, issuerRow)).toBeNull();
});
