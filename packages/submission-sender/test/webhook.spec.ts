import { expect, test } from 'bun:test';
import { createHarness, message, submitInput } from './fixtures.js';

async function started(options?: Parameters<typeof createHarness>[0]) {
  const h = createHarness(options);
  await h.sender.submit(submitInput());
  return h;
}

test('the same message twice applies once and answers 200 both times', async () => {
  const h = await started();
  const received = message({ id: 'msg_a', type: 'received', seq: 1 });
  const first = await h.deliver(received);
  const second = await h.deliver(received);
  const stored = await h.store.find('sub_1');
  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  expect(first.headers.get('content-type')).toBe('application/json');
  const body = await second.json();
  expect(body).toEqual({ id: 'msg_a' });
  expect(stored?.notes.filter((note) => note.text === 'Receipt confirmed')).toHaveLength(1);
  const state = await h.workflow.state('sub_1');
  expect(state).toBe('RECEIPT_CONFIRMED');
});

test('two deliveries of one message in the same tick apply once', async () => {
  const h = await started();
  const accepted = message({ id: 'msg_a', type: 'accepted', seq: 1 });
  const [first, second] = await Promise.all([h.deliver(accepted), h.deliver(accepted)]);
  const stored = await h.store.find('sub_1');
  expect([first.status, second.status]).toEqual([200, 200]);
  expect(stored?.notes.filter((note) => note.text === 'Accepted')).toHaveLength(1);
});

test('an unknown aRef answers 404 and records nothing', async () => {
  const h = await started();
  const response = await h.deliver(message({ aRef: 'nope' }));
  expect(response.status).toBe(404);
  const body = await response.json();
  expect(body).toEqual({ error: 'unknown-submission' });
  const recorded = await h.store.recordMessage(message({ aRef: 'nope' }));
  expect(recorded).toBe(true);
});

test('a body that does not parse answers 400 with the issues', async () => {
  const h = await started();
  const response = await h.deliverBody(JSON.stringify({ id: 'msg_1' }));
  const parsed: { issues: string[] } = await response.json();
  expect(response.status).toBe(400);
  expect(parsed.issues.length).toBeGreaterThan(0);
});

test('a body that is not JSON answers 400', async () => {
  const h = await started();
  const response = await h.deliverBody('not json');
  expect(response.status).toBe(400);
});

test('a PAUSED peer answers 403', async () => {
  const h = await started({ peerStatus: 'PAUSED' });
  const response = await h.deliver(message());
  expect(response.status).toBe(403);
  const body = await response.json();
  expect(body).toEqual({ error: 'peer-not-active' });
});

test('a message from an origin that is not a partner answers 401 not-trusted', async () => {
  const h = await started();
  const response = await h.deliver(message(), 'stranger');
  expect(response.status).toBe(401);
  const body = await response.json();
  expect(body).toEqual({ error: 'not-trusted' });
});

test('a request without a token answers 401', async () => {
  const h = await started();
  const url = 'https://a.example/v1/peer/submission-sender/webhook';
  const response = await h.sender.handle(new Request(url, { method: 'POST', body: '{}' }));
  expect(response.status).toBe(401);
});

test('jwks is served and anything else is 404', async () => {
  const h = createHarness();
  const jwks = await h.sender.handle(new Request('https://a.example/.well-known/jwks.json'));
  const other = await h.sender.handle(new Request('https://a.example/elsewhere'));
  expect(jwks.status).toBe(200);
  expect(other.status).toBe(404);
});

test('a throw while applying becomes a flagged note and still answers 200', async () => {
  const h = await started({ transitionThrows: true });
  const response = await h.deliver(message({ type: 'received' }));
  const stored = await h.store.find('sub_1');
  expect(response.status).toBe(200);
  expect(stored?.notes).toEqual([
    expect.objectContaining({ text: 'Could not apply received', flagged: true, version: 1 }),
  ]);
});

test('a status message from another ACTIVE receiver answers 403 and changes nothing', async () => {
  const h = await started();
  const accepted = message({ id: 'msg_b2', type: 'accepted', seq: 1 });
  const response = await h.deliver(accepted, 'other');
  const body = await response.json();
  const stored = await h.store.find('sub_1');
  const state = await h.workflow.state('sub_1');
  const unrecorded = await h.store.recordMessage(accepted);
  expect(response.status).toBe(403);
  expect(body).toEqual({ error: 'wrong-peer' });
  expect(state).toBe('PENDING');
  expect(stored?.notes).toEqual([]);
  expect(unrecorded).toBe(true);
});
