import { expect, test } from 'bun:test';
import { A, createHarness, submitBody } from './fixtures.js';

const MAX_ATTEMPTS = 5;

function message(id: string, peerOrigin = A) {
  const draft = {
    id,
    type: 'received',
    sentAt: '2026-01-01T00:00:00.000Z',
    aRef: 'sub_1',
    bId: 'b_1',
    version: 1,
    data: {},
  };
  return { draft, entry: { peerOrigin, dueAt: 0 } };
}

test('a failed send stays pending until its due time and fails after the last attempt', async () => {
  const h = createHarness();
  const bId = await h.submit();
  const start = h.clock.now();
  h.a.webhookStatus = 500;
  await h.receiver.fetchFiles(bId);
  const [first] = await h.store.outbox();
  expect(first).toMatchObject({ state: 'pending', attempts: 1, dueAt: start + 1_000 });
  h.clock.advance(999);
  await h.receiver.flush();
  expect(h.a.webhooks).toHaveLength(1);
  for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt += 1) {
    const [entry] = await h.store.outbox();
    h.clock.advance(entry!.dueAt - h.clock.now());
    await h.receiver.flush();
  }
  const [last] = await h.store.outbox();
  const ids = new Set(h.a.webhooks.map((item) => item.message.id));
  expect(last).toMatchObject({ state: 'failed', attempts: MAX_ATTEMPTS });
  expect(h.a.webhooks).toHaveLength(MAX_ATTEMPTS);
  expect([...ids]).toEqual([last!.message.id]);
});

test('a later message is sent on its own flush while an earlier one waits to retry', async () => {
  const h = createHarness();
  const bId = await h.submit();
  await h.receiver.fetchFiles(bId);
  await h.receiver.transition({ bId, transition: 'process' });
  await h.receiver.transition({ bId, transition: 'start_screening' });
  h.a.webhookStatus = 500;
  await h.receiver.transition({ bId, transition: 'accept' });
  h.a.webhookStatus = 200;
  const data = { doi: '10.1/x', url: 'https://b.example/x' };
  await h.receiver.transition({ bId, transition: 'post', data });
  h.clock.advance(1_000);
  await h.receiver.flush();
  const delivered = h.a.webhooks.map((item) => item.message.type);
  expect(delivered).toEqual(['received', 'in_screening', 'accepted', 'posted', 'accepted']);
});

test('a paused peer keeps entries pending without an attempt until it is active again', async () => {
  const h = createHarness();
  const bId = await h.submit();
  h.peers.setStatus(A, 'PAUSED');
  await h.receiver.fetchFiles(bId);
  await h.receiver.transition({ bId, transition: 'process' });
  await h.receiver.transition({ bId, transition: 'start_screening' });
  const waiting = await h.store.outbox();
  expect(waiting.map((entry) => [entry.state, entry.attempts])).toEqual([
    ['pending', 0],
    ['pending', 0],
  ]);
  h.peers.setStatus(A, 'ACTIVE');
  await h.receiver.flush();
  const sent = await h.store.outbox();
  expect(h.a.webhooks.map((item) => item.message.seq)).toEqual([1, 2]);
  expect(sent.map((entry) => entry.state)).toEqual(['sent', 'sent']);
});

test('an entry whose peer has no row stays pending without an attempt', async () => {
  const h = createHarness();
  const { draft, entry } = message('m1', 'https://unknown.example');
  await h.store.enqueue(draft, entry);
  await h.receiver.flush();
  const outbox = await h.store.outbox();
  expect(outbox).toMatchObject([{ state: 'pending', attempts: 0, dueAt: 0 }]);
});

test('two flushes started together send each entry once', async () => {
  const h = createHarness();
  const first = message('m1');
  const second = message('m2');
  await h.store.enqueue(first.draft, first.entry);
  await h.store.enqueue(second.draft, second.entry);
  await Promise.all([h.receiver.flush(), h.receiver.flush()]);
  expect(h.a.webhooks.map((item) => item.message.id)).toEqual(['m1', 'm2']);
});

test('a second version restarts seq at 1', async () => {
  const h = createHarness();
  const bId = await h.submit();
  await h.receiver.fetchFiles(bId);
  await h.receiver.transition({ bId, transition: 'process' });
  await h.receiver.transition({ bId, transition: 'start_screening' });
  const notes = { notes: 'Fix it' };
  await h.receiver.transition({ bId, transition: 'request_changes', data: notes });
  await h.submitAs(submitBody({ version: 2 }), { key: 'k2' });
  await h.receiver.fetchFiles(bId);
  const sent = h.a.webhooks.map((item) => [item.message.version, item.message.seq]);
  expect(sent).toEqual([
    [1, 1],
    [1, 2],
    [1, 3],
    [2, 1],
  ]);
});

test('after a message fails for good, B keeps moving and sends the next one', async () => {
  const h = createHarness();
  const bId = await h.submit();
  await h.receiver.fetchFiles(bId);
  await h.receiver.transition({ bId, transition: 'process' });
  await h.receiver.transition({ bId, transition: 'start_screening' });
  h.a.webhookStatus = 500;
  await h.receiver.transition({ bId, transition: 'accept' });
  for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt += 1) {
    const entries = await h.store.outbox();
    h.clock.advance(entries.at(-1)!.dueAt - h.clock.now());
    await h.receiver.flush();
  }
  h.a.webhookStatus = 200;
  const data = { doi: '10.1/x', url: 'https://b.example/x' };
  const outcome = await h.receiver.transition({ bId, transition: 'post', data });
  const entries = await h.store.outbox();
  expect(outcome).toEqual({ ok: true, state: 'POSTED' });
  expect(entries.map((entry) => [entry.message.type, entry.state])).toEqual([
    ['received', 'sent'],
    ['in_screening', 'sent'],
    ['accepted', 'failed'],
    ['posted', 'sent'],
  ]);
});
