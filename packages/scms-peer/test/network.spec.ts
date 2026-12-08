import { expect, test } from 'bun:test';
import { authorizeRequest, createSignedRequest } from '../src/authorize.js';
import { JWKS_PATH } from '../src/contract.js';
import { createManualClock } from '../src/clock.js';
import {
  createMemoryNetwork,
  createMemoryPeerStore,
  createSequentialIds,
  type MemoryNetwork,
} from '../src/memory/index.js';
import { createFakeKeyPair, createFakeVerifier } from '../src/memory/keys.js';
import { jwksResponse } from '../src/token.js';

const A = 'https://a.example';
const B = 'https://b.example';
const SUBMISSIONS = `${B}/v1/peer/submission-receiver/submissions`;

function post(url: string, body: string, headers?: Record<string, string>): Request {
  return new Request(url, { method: 'POST', body, headers });
}

async function echo(request: Request): Promise<Response> {
  const body = await request.text();
  return new Response(`echo:${body}`, { status: 201 });
}

function untilHeld(network: MemoryNetwork, count: number): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (network.held().length === count) {
        stop();
        resolve();
      }
    };
    const stop = network.subscribe(check);
    check();
  });
}

test('auto mode delivers at once and logs the exchange', async () => {
  const network = createMemoryNetwork({ mode: 'auto' });
  network.register(B, echo);
  const response = await network.transportFor(A)(post(`${SUBMISSIONS}?draft=1`, 'hello'));
  const text = await response.text();
  expect(response.status).toBe(201);
  expect(text).toBe('echo:hello');
  expect(network.log()).toEqual([
    {
      id: 1,
      from: A,
      to: B,
      method: 'POST',
      path: '/v1/peer/submission-receiver/submissions',
      requestBody: 'hello',
      tampered: false,
      forged: false,
      outcome: 'delivered',
      status: 201,
      responseBody: 'echo:hello',
      requestOrder: 1,
      responseOrder: 2,
    },
  ]);
});

test('manual mode holds a request until it is delivered', async () => {
  const network = createMemoryNetwork({ mode: 'manual' });
  network.register(B, echo);
  let settled = false;
  const pending = network.transportFor(A)(post(SUBMISSIONS, 'hello'));
  void pending.then(() => {
    settled = true;
  });
  await untilHeld(network, 1);
  expect(settled).toBe(false);
  expect(network.held()[0]).toMatchObject({ id: 1, outcome: 'held', responseOrder: null });
  network.deliver(1);
  const response = await pending;
  const text = await response.text();
  expect(text).toBe('echo:hello');
  expect(network.held()).toEqual([]);
  expect(network.log()[0]?.outcome).toBe('delivered');
});

test('a handler that makes its own held call stays handling until that call is delivered', async () => {
  const network = createMemoryNetwork({ mode: 'manual' });
  network.register(A, async () => new Response('keys'));
  network.register(B, async () => {
    const keys = await network.transportFor(B)(new Request(`${A}${JWKS_PATH}`));
    const text = await keys.text();
    return new Response(`nested:${text}`);
  });
  const pending = network.transportFor(A)(post(SUBMISSIONS, 'hello'));
  await untilHeld(network, 1);
  network.deliver(1);
  await untilHeld(network, 1);
  expect(network.log()[0]?.outcome).toBe('handling');
  expect(network.held()).toEqual([
    expect.objectContaining({
      id: 2,
      from: B,
      to: A,
      method: 'GET',
      path: JWKS_PATH,
      requestBody: '',
    }),
  ]);
  network.deliver(2);
  const response = await pending;
  const text = await response.text();
  expect(text).toBe('nested:keys');
  const [outer, inner] = network.log();
  expect(outer?.outcome).toBe('delivered');
  expect(inner?.outcome).toBe('delivered');
  expect(inner!.responseOrder!).toBeLessThan(outer!.responseOrder!);
});

test('loseResponse runs the handler once and rejects the sender with timeout', async () => {
  const network = createMemoryNetwork({ mode: 'manual' });
  let runs = 0;
  network.register(B, async (request) => {
    runs += 1;
    return echo(request);
  });
  const pending = network.transportFor(A)(post(SUBMISSIONS, 'hello'));
  await untilHeld(network, 1);
  network.loseResponse(1);
  await expect(pending).rejects.toThrow('timeout');
  expect(runs).toBe(1);
  expect(network.log()[0]).toMatchObject({
    outcome: 'response-lost',
    status: 201,
    responseBody: 'echo:hello',
    responseOrder: 2,
  });
});

test('drop rejects the sender with timeout and never runs the handler', async () => {
  const network = createMemoryNetwork({ mode: 'manual' });
  let runs = 0;
  network.register(B, async (request) => {
    runs += 1;
    return echo(request);
  });
  const pending = network.transportFor(A)(post(SUBMISSIONS, 'hello'));
  await untilHeld(network, 1);
  network.drop(1);
  await expect(pending).rejects.toThrow('timeout');
  expect(runs).toBe(0);
  expect(network.log()[0]).toMatchObject({
    outcome: 'dropped',
    status: null,
    responseBody: null,
    responseOrder: 2,
  });
});

test('tamper hands the handler the new body with the original Authorization header', async () => {
  const network = createMemoryNetwork({ mode: 'manual' });
  const seen: { body: string; authorization: string | null }[] = [];
  network.register(B, async (request) => {
    const body = await request.text();
    seen.push({ body, authorization: request.headers.get('authorization') });
    return new Response('ok');
  });
  const request = post(SUBMISSIONS, '{"x":1}', { authorization: 'Bearer original' });
  const pending = network.transportFor(A)(request);
  await untilHeld(network, 1);
  network.tamper(1, '{"x":2}');
  network.deliver(1);
  await pending;
  expect(seen).toEqual([{ body: '{"x":2}', authorization: 'Bearer original' }]);
  expect(network.log()[0]).toMatchObject({ tampered: true, requestBody: '{"x":2}' });
});

test('forge hands the handler a token authorizeRequest refuses with bad-signature', async () => {
  const network = createMemoryNetwork({ mode: 'manual' });
  const keysA = createFakeKeyPair(A);
  const clock = createManualClock(1_000_000);
  const newId = createSequentialIds();
  const verifier = createFakeVerifier(async () => jwksResponse(keysA.jwks));
  const peers = createMemoryPeerStore([
    { integration: 'submission-sender', origin: A, status: 'ACTIVE' },
  ]);
  const transport = network.transportFor(A);
  const contextA = { origin: A, keys: keysA, verifier, peers, clock, transport, newId };
  const contextB = { ...contextA, origin: B, keys: createFakeKeyPair(B) };
  network.register(B, async (request) => {
    const result = await authorizeRequest(request, {
      context: contextB,
      integration: 'submission-sender',
    });
    return Response.json(result);
  });
  const signed = await createSignedRequest(SUBMISSIONS, '{}', { context: contextA, audience: B });
  const pending = transport(signed);
  await untilHeld(network, 1);
  network.forge(1);
  network.deliver(1);
  const response = await pending;
  const result = await response.json();
  expect(result).toEqual({ ok: false, status: 401, reason: 'bad-signature' });
  expect(network.log()[0]?.forged).toBe(true);
});

test('tamper and forge both apply to one held exchange and each notifies', async () => {
  const network = createMemoryNetwork({ mode: 'manual' });
  const seen: { body: string; authorization: string | null }[] = [];
  network.register(B, async (request) => {
    const body = await request.text();
    seen.push({ body, authorization: request.headers.get('authorization') });
    return new Response('ok');
  });
  const pending = network.transportFor(A)(
    post(SUBMISSIONS, '{}', { authorization: 'Bearer fake.payload.fake-a' }),
  );
  await untilHeld(network, 1);
  let notified = 0;
  const stop = network.subscribe(() => {
    notified += 1;
  });
  network.tamper(1, '{"x":2}');
  network.forge(1);
  stop();
  network.deliver(1);
  await pending;
  expect(notified).toBe(2);
  expect(seen).toEqual([{ body: '{"x":2}', authorization: 'Bearer fake.payload.forged' }]);
  expect(network.log()[0]).toMatchObject({ tampered: true, forged: true });
});

test('a handler that throws answers the sender with a 500', async () => {
  const network = createMemoryNetwork({ mode: 'auto' });
  network.register(B, async () => {
    throw new Error('boom');
  });
  const response = await network.transportFor(A)(post(SUBMISSIONS, 'hello'));
  const body = await response.json();
  expect(response.status).toBe(500);
  expect(body).toEqual({ error: 'boom' });
});

test('a handler that returns an already read Response answers the sender with a 500', async () => {
  const network = createMemoryNetwork({ mode: 'auto' });
  network.register(B, async () => {
    const response = new Response('used');
    await response.text();
    return response;
  });
  const response = await network.transportFor(A)(post(SUBMISSIONS, 'hello'));
  const body = await response.json();
  expect(response.status).toBe(500);
  expect(body).toHaveProperty('error');
  expect(network.log()[0]).toMatchObject({ outcome: 'delivered', status: 500 });
});

const actions = [
  { action: 'deliver', outcome: 'delivered', settled: 'resolved' },
  { action: 'loseResponse', outcome: 'response-lost', settled: 'rejected' },
  { action: 'drop', outcome: 'dropped', settled: 'rejected' },
] as const;

test.each(actions)(
  'a subscriber that throws does not stop $action from settling the sender',
  async ({ action, outcome, settled }) => {
    const network = createMemoryNetwork({ mode: 'manual' });
    network.register(B, echo);
    const pending = network.transportFor(A)(post(SUBMISSIONS, 'hello'));
    const result = pending.then(
      () => 'resolved',
      () => 'rejected',
    );
    await untilHeld(network, 1);
    network.subscribe(() => {
      throw new Error('listener');
    });
    network[action](1);
    const answer = await result;
    expect(answer).toBe(settled);
    expect(network.log()[0]?.outcome).toBe(outcome);
  },
);

test.each([
  { action: 'loseResponse', outcomes: ['held', 'handling', 'response-lost'] },
  { action: 'drop', outcomes: ['held', 'dropped'] },
] as const)('subscribe sees every outcome of $action', async ({ action, outcomes }) => {
  const network = createMemoryNetwork({ mode: 'manual' });
  network.register(B, echo);
  const seen: (string | undefined)[] = [];
  network.subscribe(() => {
    seen.push(network.log()[0]?.outcome);
  });
  const pending = network.transportFor(A)(post(SUBMISSIONS, 'hello'));
  await untilHeld(network, 1);
  network[action](1);
  await expect(pending).rejects.toThrow('timeout');
  expect(seen).toEqual([...outcomes]);
});

test('a request to an origin with no handler rejects with unreachable', async () => {
  const network = createMemoryNetwork({ mode: 'auto' });
  const pending = network.transportFor(A)(post('https://c.example/x', 'hello'));
  await expect(pending).rejects.toThrow('unreachable');
});

test('a shared nextOrder interleaves two exchanges with the host events', async () => {
  let count = 0;
  const nextOrder = () => {
    count += 1;
    return count;
  };
  const network = createMemoryNetwork({ mode: 'manual', nextOrder });
  network.register(B, echo);
  const transport = network.transportFor(A);
  const first = transport(post(SUBMISSIONS, 'one'));
  await untilHeld(network, 1);
  const second = transport(post(SUBMISSIONS, 'two'));
  await untilHeld(network, 2);
  const hostEvent = nextOrder();
  network.deliver(2);
  await second;
  network.deliver(1);
  await first;
  const orders = network
    .log()
    .map(({ requestOrder, responseOrder }) => [requestOrder, responseOrder]);
  expect(hostEvent).toBe(3);
  expect(orders).toEqual([
    [1, 5],
    [2, 4],
  ]);
});

test('subscribe fires on every outcome change until unsubscribed', async () => {
  const network = createMemoryNetwork({ mode: 'manual' });
  network.register(B, echo);
  const outcomes: (string | undefined)[] = [];
  const stop = network.subscribe(() => {
    outcomes.push(network.log()[0]?.outcome);
  });
  const pending = network.transportFor(A)(post(SUBMISSIONS, 'hello'));
  await untilHeld(network, 1);
  network.deliver(1);
  await pending;
  stop();
  const second = network.transportFor(A)(post(SUBMISSIONS, 'again'));
  await untilHeld(network, 1);
  network.drop(2);
  await expect(second).rejects.toThrow('timeout');
  expect(outcomes).toEqual(['held', 'handling', 'delivered']);
});

test('acting on an exchange that is not held throws', async () => {
  const network = createMemoryNetwork({ mode: 'manual' });
  network.register(B, echo);
  const pending = network.transportFor(A)(post(SUBMISSIONS, 'hello'));
  await untilHeld(network, 1);
  network.deliver(1);
  expect(() => network.deliver(1)).toThrow('Exchange 1 is not held');
  expect(() => network.tamper(1, 'x')).toThrow('Exchange 1 is not held');
  expect(() => network.drop(9)).toThrow('Exchange 9 is not held');
  await pending;
});
