import { expect, test } from 'bun:test';
import type { StatusMessage } from '@curvenote/scms-peer';
import { createMemoryReceiverStore } from '../src/memory.js';
import type { ReceivedVersion } from '../src/store.js';

const head = { bId: 'b_1', aRef: 'sub_1', peerOrigin: 'https://a.example' };

function version(key: string, number = 1): ReceivedVersion {
  return {
    version: number,
    idempotencyKey: key,
    bodyHash: 'hash',
    metadata: {},
    files: [],
    filesState: 'waiting',
  };
}

function message(id: string, number = 1): Omit<StatusMessage, 'seq'> {
  return {
    id,
    type: 'received',
    sentAt: '2026-01-01T00:00:00.000Z',
    aRef: 'sub_1',
    bId: 'b_1',
    version: number,
    data: {},
  };
}

const entry = { peerOrigin: 'https://a.example', dueAt: 0 };

test('addVersion returns false for a reused key', async () => {
  const store = createMemoryReceiverStore();
  const first = await store.addVersion(head, version('k1'));
  const reused = await store.addVersion(head, version('k1', 2));
  const stored = await store.findByBId('b_1');
  expect(first).toBe(true);
  expect(reused).toBe(false);
  expect(stored?.versions).toHaveLength(1);
});

test('addVersion refuses a version number the submission already has', async () => {
  const store = createMemoryReceiverStore();
  await store.addVersion(head, version('k1'));
  const added = await store.addVersion(head, version('k2'));
  expect(added).toBe(false);
});

test('addVersion refuses a second submission for the same peer and aRef', async () => {
  const store = createMemoryReceiverStore();
  await store.addVersion(head, version('k1'));
  const added = await store.addVersion({ ...head, bId: 'b_2' }, version('k2', 2));
  const missing = await store.findByBId('b_2');
  expect(added).toBe(false);
  expect(missing).toBeNull();
});

test('enqueue numbers messages per submission and version', async () => {
  const store = createMemoryReceiverStore();
  const first = await store.enqueue(message('m1'), entry);
  const second = await store.enqueue(message('m2'), entry);
  const next = await store.enqueue(message('m3', 2), entry);
  expect([first, second, next].map((item) => item.message.seq)).toEqual([1, 2, 1]);
});

test('claimDue returns due pending entries in enqueue order and claims each once', async () => {
  const store = createMemoryReceiverStore();
  await store.enqueue(message('m1'), { ...entry, dueAt: 100 });
  await store.enqueue(message('m2'), { ...entry, dueAt: 50 });
  await store.enqueue(message('m3'), { ...entry, dueAt: 500 });
  const claimed = await store.claimDue(100);
  expect(claimed.map((item) => item.message.id)).toEqual(['m1', 'm2']);
  expect(claimed.every((item) => item.state === 'sending')).toBe(true);
  const again = await store.claimDue(100);
  expect(again).toEqual([]);
});

test('claimDue keeps enqueue order across versions whose seq restarts', async () => {
  const store = createMemoryReceiverStore();
  await store.enqueue(message('m1'), entry);
  await store.enqueue(message('m2'), entry);
  await store.enqueue(message('m3'), entry);
  await store.enqueue(message('m4', 2), entry);
  const claimed = await store.claimDue(0);
  expect(claimed.map((item) => [item.message.id, item.message.seq])).toEqual([
    ['m1', 1],
    ['m2', 2],
    ['m3', 3],
    ['m4', 1],
  ]);
});

test('claimFiles moves a waiting version to fetching once', async () => {
  const store = createMemoryReceiverStore();
  await store.addVersion(head, version('k1'));
  const first = await store.claimFiles('b_1', 1);
  const second = await store.claimFiles('b_1', 1);
  const missing = await store.claimFiles('b_2', 1);
  const stored = await store.findByBId('b_1');
  expect([first, second, missing]).toEqual([true, false, false]);
  expect(stored?.versions[0]?.filesState).toBe('fetching');
});

test('messagesFor lists one version of one submission in seq order', async () => {
  const store = createMemoryReceiverStore();
  await store.enqueue(message('m1'), entry);
  await store.enqueue({ ...message('other'), bId: 'b_2' }, entry);
  await store.enqueue(message('v2', 2), entry);
  await store.enqueue(message('m2'), entry);
  const messages = await store.messagesFor('b_1', 1);
  expect(messages.map((item) => [item.id, item.seq])).toEqual([
    ['m1', 1],
    ['m2', 2],
  ]);
});
