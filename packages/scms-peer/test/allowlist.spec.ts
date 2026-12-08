import { expect, test } from 'bun:test';
import { createAllowlistPeerStore } from '../src/allowlist.js';
import { createSignedRequest } from '../src/authorize.js';
import { createManualClock } from '../src/clock.js';
import { pingPath, RECEIVER_INTEGRATION, SENDER_INTEGRATION } from '../src/contract.js';
import { createSequentialIds } from '../src/memory/index.js';
import { createFakeKeyPair, createFakeVerifier } from '../src/memory/keys.js';
import type { PeerContext } from '../src/peers.js';
import { answerPing } from '../src/ping.js';
import { jwksResponse, type Transport } from '../src/token.js';

const SELF = 'https://doi.example';
const claimJti = async () => true;

test('a listed origin is an Active partner that sends us requests', async () => {
  const store = createAllowlistPeerStore({
    self: SELF,
    partners: ['https://workspace.example'],
    claimJti,
  });
  expect(await store.find('https://workspace.example', SENDER_INTEGRATION)).toEqual({
    origin: 'https://workspace.example',
    integration: SENDER_INTEGRATION,
    status: 'ACTIVE',
  });
});

test('an origin not on the list, or the other direction, is unknown', async () => {
  const store = createAllowlistPeerStore({
    self: SELF,
    partners: ['https://workspace.example'],
    claimJti,
  });
  expect(await store.find('https://preprints.example', SENDER_INTEGRATION)).toBeNull();
  expect(await store.find('https://workspace.example', RECEIVER_INTEGRATION)).toBeNull();
});

test('entries are normalized, so a trailing slash or capitals still match', async () => {
  const store = createAllowlistPeerStore({
    self: SELF,
    partners: ['https://Workspace.example/', 'https://workspace.example'],
    claimJti,
  });
  expect(store.rows.map((row) => row.origin)).toEqual(['https://workspace.example']);
  expect(await store.find('https://workspace.example', SENDER_INTEGRATION)).not.toBeNull();
});

test('an entry that is not a bare origin stops the service at startup', () => {
  expect(() =>
    createAllowlistPeerStore({ self: SELF, partners: ['https://workspace.example/api'], claimJti }),
  ).toThrow('https://workspace.example/api is not a peer origin: it has a path');
});

test('a bad self origin is named, even with no partners', () => {
  expect(() => createAllowlistPeerStore({ self: 'doi.example', partners: [], claimJti })).toThrow(
    "doi.example is not this service's origin: not a URL",
  );
});

test('the rows are frozen, so trust cannot change after startup', async () => {
  const store = createAllowlistPeerStore({
    self: SELF,
    partners: ['https://workspace.example'],
    claimJti,
  });
  expect(Object.isFrozen(store.rows)).toBe(true);
  expect(Object.isFrozen(store.rows[0])).toBe(true);
  expect(() => {
    (store.rows[0] as { status: string }).status = 'INACTIVE';
  }).toThrow();
  const found = await store.find('https://workspace.example', SENDER_INTEGRATION);
  expect(found?.status).toBe('ACTIVE');
});

test('replay claims go to the claimJti the service supplies', async () => {
  const seen: string[] = [];
  const store = createAllowlistPeerStore({
    self: SELF,
    partners: [],
    claimJti: async (issuer, jti) => {
      seen.push(`${issuer} ${jti}`);
      return false;
    },
  });
  expect(await store.claimJti('https://workspace.example', 'jti_1', 0)).toBe(false);
  expect(seen).toEqual(['https://workspace.example jti_1']);
});

function contextFor(
  origin: string,
  transport: Transport,
  peers: PeerContext['peers'],
): PeerContext {
  return {
    origin,
    keys: createFakeKeyPair(origin),
    verifier: createFakeVerifier(transport),
    peers,
    clock: createManualClock(1_000_000),
    transport,
    newId: createSequentialIds(),
  };
}

async function pingFrom(origin: string): Promise<Response> {
  const keyPages: Transport = async (request) => {
    const sender = new URL(request.url).origin;
    return jwksResponse(createFakeKeyPair(sender).jwks);
  };
  const peers = createAllowlistPeerStore({
    self: SELF,
    partners: ['https://workspace.example'],
    claimJti,
  });
  const selfContext = contextFor(SELF, keyPages, peers);
  const senderContext = contextFor(origin, keyPages, peers);
  const request = await createSignedRequest(
    SELF + pingPath(RECEIVER_INTEGRATION),
    JSON.stringify({ ping: 'ping_1' }),
    { context: senderContext, audience: SELF },
  );
  return answerPing(request, selfContext, RECEIVER_INTEGRATION);
}

test('answerPing accepts a ping from a listed origin and refuses one from an unlisted origin', async () => {
  const listed = await pingFrom('https://workspace.example');
  const unlisted = await pingFrom('https://preprints.example');
  expect(await listed.json()).toEqual({ ok: true });
  expect([unlisted.status, await unlisted.json()]).toEqual([
    401,
    { ok: false, reason: 'not-trusted' },
  ]);
});
