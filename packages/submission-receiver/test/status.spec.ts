import { expect, test } from 'bun:test';
import { createHarness, submitBody } from './fixtures.js';

type Harness = ReturnType<typeof createHarness>;

type Reply = { messages?: { type: string; seq: number }[] };

async function ask(
  h: Harness,
  version = 1,
  from?: 'other',
): Promise<{ status: number; body: Reply }> {
  const response = await h.statusAs(JSON.stringify({ aRef: 'sub_1', version }), from);
  const body: Reply = await response.json();
  return { status: response.status, body };
}

async function screened(h: Harness): Promise<string> {
  const bId = await h.submit();
  await h.receiver.fetchFiles(bId);
  await h.receiver.transition({ bId, transition: 'process' });
  await h.receiver.transition({ bId, transition: 'start_screening' });
  return bId;
}

test('A gets every message of the version in seq order, whether sent, pending or failed', async () => {
  const h = createHarness();
  const bId = await screened(h);
  const [, screening] = await h.store.outbox();
  await h.store.updateEntry({ ...screening!, state: 'failed', attempts: 5 });
  h.a.webhookStatus = 500;
  await h.receiver.transition({ bId, transition: 'accept' });
  const { status, body } = await ask(h);
  expect(status).toBe(200);
  expect(Object.keys(body)).toEqual(['messages']);
  expect(body.messages?.map((item) => [item.seq, item.type])).toEqual([
    [1, 'received'],
    [2, 'in_screening'],
    [3, 'accepted'],
  ]);
});

test('only the asked version is listed', async () => {
  const h = createHarness();
  const bId = await screened(h);
  await h.receiver.transition({ bId, transition: 'request_changes', data: { notes: 'More' } });
  await h.submitAs(submitBody({ version: 2 }), { key: 'k2' });
  await h.receiver.fetchFiles(bId);
  const { body } = await ask(h, 2);
  expect(body.messages?.map((item) => [item.seq, item.type])).toEqual([[1, 'received']]);
});

test('a version B never received is not found', async () => {
  const h = createHarness();
  await screened(h);
  const { status, body } = await ask(h, 2);
  expect(status).toBe(404);
  expect(body).toEqual({ error: 'unknown-version' });
});

test('another peer cannot read a submission A sent', async () => {
  const h = createHarness();
  await screened(h);
  const { status, body } = await ask(h, 1, 'other');
  expect(status).toBe(404);
  expect(body).toEqual({ error: 'unknown-submission' });
});

test('a query from an origin that is not a partner gets 401 not-trusted', async () => {
  const h = createHarness();
  const response = await h.statusAs(JSON.stringify({ aRef: 'sub_1', version: 1 }), 'stranger');
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: 'not-trusted' });
});

test('a paused peer is refused before the query is read', async () => {
  const h = createHarness({ peerStatus: 'PAUSED' });
  const { status, body } = await ask(h);
  expect(status).toBe(403);
  expect(body).toEqual({ error: 'peer-not-active' });
});

test('a query without a version is refused', async () => {
  const h = createHarness();
  const response = await h.statusAs(JSON.stringify({ aRef: 'sub_1' }));
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ issues: ['version must be a positive integer'] });
});
