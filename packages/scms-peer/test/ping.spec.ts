import { describe, expect, test } from 'bun:test';
import { createSignedRequest } from '../src/authorize.js';
import { createManualClock } from '../src/clock.js';
import { createMemoryPeerStore, createSequentialIds } from '../src/memory/index.js';
import { createFakeKeyPair, createFakeVerifier, forgeToken } from '../src/memory/keys.js';
import type { PeerContext, PeerRow } from '../src/peers.js';
import { answerPing, parsePingAnswer, pingPeer } from '../src/ping.js';
import { jwksResponse, type Transport } from '../src/token.js';

test('a ping answer is ok, or a refusal naming the failed check', () => {
  expect(parsePingAnswer({ ok: true })).toEqual({ ok: true, value: { ok: true } });
  expect(parsePingAnswer({ ok: false, reason: 'replayed' })).toEqual({
    ok: true,
    value: { ok: false, reason: 'replayed' },
  });
  expect(parsePingAnswer({ ok: false, reason: 'not-configured' }).ok).toBe(true);
  expect(parsePingAnswer({ ok: false, reason: 'not-trusted' }).ok).toBe(true);
});

test('a refusal with a reason the contract does not name is not a ping answer', () => {
  expect(parsePingAnswer({ ok: false, reason: 'teapot' }).ok).toBe(false);
  expect(parsePingAnswer({ ok: false }).ok).toBe(false);
  expect(parsePingAnswer('<html>').ok).toBe(false);
});

const SENDER = 'https://sender.example';
const RECEIVER = 'https://receiver.example';
const receiverRow: PeerRow = {
  integration: 'submission-receiver',
  origin: RECEIVER,
  status: 'ACTIVE',
};

function contextFor(origin: string, transport: Transport, rows: PeerRow[] = []): PeerContext {
  return {
    origin,
    keys: createFakeKeyPair(origin),
    verifier: createFakeVerifier(transport),
    peers: createMemoryPeerStore(rows),
    clock: createManualClock(1_000_000),
    transport,
    newId: createSequentialIds(),
  };
}

function answering(response: () => Response | Promise<Response>): Transport {
  return async () => response();
}

describe('pingPeer', () => {
  test('a peer that answers ok, to the ping path of the row integration', async () => {
    const seen: Request[] = [];
    const transport: Transport = async (request) => {
      seen.push(request);
      return Response.json({ ok: true });
    };
    const outcome = await pingPeer(contextFor(SENDER, transport), receiverRow);
    expect(outcome).toEqual({ ok: true });
    expect(seen[0].url).toBe('https://receiver.example/v1/peer/submission-receiver/ping');
    expect(seen[0].method).toBe('POST');
    expect(seen[0].headers.get('authorization')).toMatch(/^Bearer /);
    expect(JSON.parse(await seen[0].text())).toEqual({ ping: expect.any(String) });
  });

  test('a peer that refuses names the reason and the status', async () => {
    const transport = answering(() =>
      Response.json({ ok: false, reason: 'unknown-peer' }, { status: 403 }),
    );
    const outcome = await pingPeer(contextFor(SENDER, transport), receiverRow);
    expect(outcome).toEqual({ ok: false, reason: 'unknown-peer', status: 403 });
  });

  test('a peer that cannot be reached', async () => {
    const transport: Transport = async () => {
      throw new TypeError('fetch failed');
    };
    const outcome = await pingPeer(contextFor(SENDER, transport), receiverRow);
    expect(outcome).toEqual({ ok: false, reason: 'unreachable' });
  });

  test('a peer with no signing key says not-configured with its status', async () => {
    const transport = answering(() =>
      Response.json({ ok: false, reason: 'not-configured' }, { status: 503 }),
    );
    const outcome = await pingPeer(contextFor(SENDER, transport), receiverRow);
    expect(outcome).toEqual({ ok: false, reason: 'not-configured', status: 503 });
  });

  test('a reason the contract does not know is an unexpected response', async () => {
    const transport = answering(() =>
      Response.json({ ok: false, reason: 'rate-limited' }, { status: 429 }),
    );
    const outcome = await pingPeer(contextFor(SENDER, transport), receiverRow);
    expect(outcome).toEqual({ ok: false, reason: 'unexpected-response', status: 429 });
  });

  test('an ok answer with a status outside 2xx is an unexpected response', async () => {
    const transport = answering(() => Response.json({ ok: true }, { status: 500 }));
    const outcome = await pingPeer(contextFor(SENDER, transport), receiverRow);
    expect(outcome).toEqual({ ok: false, reason: 'unexpected-response', status: 500 });
  });

  test('a peer that answers HTML', async () => {
    const transport = answering(() => new Response('<html></html>', { status: 502 }));
    const outcome = await pingPeer(contextFor(SENDER, transport), receiverRow);
    expect(outcome).toEqual({ ok: false, reason: 'unexpected-response', status: 502 });
  });
});

describe('answerPing', () => {
  function signedPing(): Promise<Request> {
    const sender = contextFor(
      SENDER,
      answering(() => Response.json({})),
    );
    return createSignedRequest(`${RECEIVER}/v1/peer/submission-receiver/ping`, '{}', {
      context: sender,
      audience: RECEIVER,
    });
  }

  const senderKeys = answering(() => jwksResponse(createFakeKeyPair(SENDER).jwks));

  test('an SCMS with no signing key answers 503 not-configured', async () => {
    const response = await answerPing(await signedPing(), null, 'submission-receiver');
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, reason: 'not-configured' });
  });

  async function forgedPing(): Promise<Request> {
    const signed = await signedPing();
    const token = forgeToken(signed.headers.get('authorization')!.replace('Bearer ', ''));
    return new Request(signed.url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: '{}',
    });
  }

  async function answerFor(request: Request, status?: PeerRow['status']) {
    const rows: PeerRow[] = status
      ? [{ integration: 'submission-sender', origin: SENDER, status }]
      : [];
    const receiver = contextFor(RECEIVER, senderKeys, rows);
    const response = await answerPing(request, receiver, 'submission-receiver');
    return [response.status, await response.json()];
  }

  const notTrusted = [401, { ok: false, reason: 'not-trusted' }];

  test('a ping from an origin this SCMS does not know is refused with 401 not-trusted', async () => {
    expect(await answerFor(await signedPing())).toEqual(notTrusted);
  });

  test('a forged ping gets the same answer whether its origin is unknown, inactive or active', async () => {
    expect(await answerFor(await forgedPing())).toEqual(notTrusted);
    expect(await answerFor(await forgedPing(), 'INACTIVE')).toEqual(notTrusted);
    expect(await answerFor(await forgedPing(), 'ACTIVE')).toEqual(notTrusted);
  });

  test('a signed ping from an inactive partner is told 403 peer-not-active', async () => {
    expect(await answerFor(await signedPing(), 'INACTIVE')).toEqual([
      403,
      { ok: false, reason: 'peer-not-active' },
    ]);
  });

  test('a receiver ping checks the sender row, the counterpart integration', async () => {
    const row: PeerRow = { integration: 'submission-sender', origin: SENDER, status: 'ACTIVE' };
    const receiver = contextFor(RECEIVER, senderKeys, [row]);
    const response = await answerPing(await signedPing(), receiver, 'submission-receiver');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });
});
