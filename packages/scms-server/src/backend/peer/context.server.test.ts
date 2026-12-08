// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, test, vi } from 'vitest';
import { exportJWK, generateKeyPair } from 'jose';
import {
  authorizeRequest,
  createManualClock,
  createSignedRequest,
  type PeerContext,
} from '@curvenote/scms-peer';
import { createMemoryPeerStore } from '@curvenote/scms-peer/memory';
import { createPeerContext } from './context.server.js';
import { createJoseSigner } from './jose.server.js';
import { publicPeerJwks, type PrivateEd25519Jwk, type SigningKeys } from './keys.server.js';

const SENDER = 'https://sender.example';
const RECEIVER = 'https://receiver.example';
const PING = `${RECEIVER}/v1/peer/submission-receiver/ping`;
const START = Date.parse('2026-11-17T10:00:00Z');

async function privateKey(kid: string): Promise<PrivateEd25519Jwk> {
  const pair = await generateKeyPair('EdDSA', { extractable: true });
  const jwk = await exportJWK(pair.privateKey);
  return { ...jwk, kid } as PrivateEd25519Jwk;
}

function serving(contexts: Record<string, () => PeerContext>): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const context = contexts[url.origin];
    if (!context || url.pathname !== '/.well-known/jwks.json') {
      return new Response('not found', { status: 404 });
    }
    return new Response(JSON.stringify(context().keys.jwks), { status: 200 });
  }) as typeof fetch;
}

async function keySet(kid: string): Promise<SigningKeys> {
  const key = await privateKey(kid);
  return { current: kid, keys: [key] };
}

async function twoParties(senderAhead = 0) {
  let senderKeys = await keySet('s-1');
  const receiverKeys = await keySet('r-1');
  const contexts: Record<string, () => PeerContext> = {
    [SENDER]: () => sender,
    [RECEIVER]: () => receiver,
  };
  const fetchImpl = serving(contexts);
  const buildSender = () =>
    createPeerContext({
      origin: SENDER,
      keys: senderKeys,
      peers: createMemoryPeerStore([]),
      fetch: fetchImpl,
      clock: createManualClock(START + senderAhead),
    });
  let sender = buildSender();
  const receiver = createPeerContext({
    origin: RECEIVER,
    keys: receiverKeys,
    peers: createMemoryPeerStore([
      { integration: 'submission-sender', origin: SENDER, status: 'ACTIVE' },
    ]),
    fetch: fetchImpl,
    clock: createManualClock(START),
  });
  return {
    receiver,
    ping: () =>
      createSignedRequest(PING, '{"hello":"world"}', { context: sender, audience: RECEIVER }),
    rotate: async () => {
      const rotated = await privateKey('s-2');
      senderKeys = { current: 's-2', keys: [...senderKeys.keys, rotated] };
      sender = buildSender();
    },
  };
}

function receive(context: PeerContext, request: Request) {
  return authorizeRequest(request, { context, integration: 'submission-sender' });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('createPeerContext', () => {
  test('the transport does not follow redirects and gives up after 10 seconds', async () => {
    const timeout = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
    const inits: RequestInit[] = [];
    const fetchImpl = (async (_input: RequestInfo | URL, init: RequestInit = {}) => {
      inits.push(init);
      return new Response(null, { status: 302 });
    }) as typeof fetch;
    const keys = await keySet('s-1');
    const context = createPeerContext({
      origin: SENDER,
      keys,
      peers: createMemoryPeerStore([]),
      fetch: fetchImpl,
    });

    const response = await context.transport(new Request(PING, { method: 'POST', body: '{}' }));
    timeout.abort();

    expect(response.status).toBe(302);
    expect(timeoutSpy).toHaveBeenCalledWith(10000);
    expect(inits[0].redirect).toBe('manual');
    expect(inits[0].signal?.aborted).toBe(true);
  });
});

describe('getPeerContext', () => {
  test('two contexts verifying for the same peer fetch its key page once', async () => {
    vi.resetModules();
    const fresh = await import('./context.server.js');
    const senderOrigin = 'https://cached-sender.example';
    const senderKeys = await keySet('s-1');
    const receiverKeys = await keySet('r-1');
    let fetches = 0;
    vi.stubGlobal('fetch', async () => {
      fetches += 1;
      return Response.json(publicPeerJwks(senderKeys));
    });
    const config = {
      api: { url: 'https://cached-receiver.example/v1', signingKeys: receiverKeys },
    } as unknown as AppConfig;
    const token = await createJoseSigner(senderKeys).sign({
      iss: senderOrigin,
      aud: 'https://cached-receiver.example',
      exp: 2000000000,
      jti: 'jti-1',
      body_sha256: 'abc',
      htm: 'POST',
      htu: 'https://cached-receiver.example/v1/peer/submission-receiver/ping',
    });
    const peer = {
      origin: senderOrigin,
      integration: 'submission-sender',
      status: 'ACTIVE',
    } as const;

    const first = fresh.getPeerContext(config);
    const second = fresh.getPeerContext(config);
    const firstClaims = await first?.verifier.verify(token, peer);
    const secondClaims = await second?.verifier.verify(token, peer);

    expect(firstClaims).toMatchObject({ iss: senderOrigin });
    expect(secondClaims).toMatchObject({ iss: senderOrigin });
    expect(fetches).toBe(1);
  });
});

describe('two SCMS instances', () => {
  test('the receiver accepts a ping the sender signed', async () => {
    const parties = await twoParties();

    const ping = await parties.ping();

    const result = await receive(parties.receiver, ping);

    expect(result).toMatchObject({ ok: true, peer: { origin: SENDER } });
  });

  test('a body changed on the way is refused', async () => {
    const parties = await twoParties();
    const signed = await parties.ping();
    const tampered = new Request(signed.url, {
      method: 'POST',
      headers: signed.headers,
      body: '{"hello":"mallory"}',
    });

    const result = await receive(parties.receiver, tampered);

    expect(result).toMatchObject({ ok: false, reason: 'body-mismatch' });
  });

  test('the same request sent twice is refused the second time', async () => {
    const parties = await twoParties();
    const signed = await parties.ping();

    const first = await receive(parties.receiver, signed.clone());
    const second = await receive(parties.receiver, signed.clone());

    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, reason: 'replayed' });
  });

  test('a sender clock one second ahead is accepted', async () => {
    const parties = await twoParties(1000);
    const ping = await parties.ping();

    const result = await receive(parties.receiver, ping);

    expect(result.ok).toBe(true);
  });

  test('after the sender rotates its key, the receiver accepts the new kid', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(START);
    const parties = await twoParties();
    const firstPing = await parties.ping();
    const before = await receive(parties.receiver, firstPing);

    await parties.rotate();
    vi.setSystemTime(START + 61000);
    const secondPing = await parties.ping();
    const after = await receive(parties.receiver, secondPing);

    expect(before.ok).toBe(true);
    expect(after.ok).toBe(true);
  });
});
