import { expect, test } from 'bun:test';
import type { StatusMessage } from '@curvenote/scms-peer';
import { createHarness, message, POSTED_WITHOUT_TRANSITION, submitInput } from './fixtures.js';

type Harness = ReturnType<typeof createHarness>;

const POSTED_DATA = { doi: '10.1/x', url: 'https://x' };

const HISTORY: StatusMessage[] = [
  message({ id: 'm1', type: 'received', seq: 1 }),
  message({ id: 'm2', type: 'in_screening', seq: 2 }),
  message({ id: 'm3', type: 'accepted', seq: 3 }),
  message({ id: 'm4', type: 'posted', seq: 4, data: POSTED_DATA }),
];

async function started(): Promise<Harness> {
  const h = createHarness();
  await h.sender.submit(submitInput());
  return h;
}

async function screened(): Promise<Harness> {
  const h = await started();
  await h.deliver(HISTORY[0]!);
  await h.deliver(HISTORY[1]!);
  return h;
}

async function textsOf(h: Harness): Promise<string[]> {
  const stored = await h.store.find('sub_1');
  return stored?.notes.map((note) => note.text) ?? [];
}

test('a message after a gap makes A ask B and apply the missed ones in order', async () => {
  const h = await started();
  h.b.history = HISTORY;
  const response = await h.deliver(HISTORY[3]!);
  const stored = await h.store.find('sub_1');
  expect(response.status).toBe(200);
  expect(h.b.statusQueries).toEqual([{ aRef: 'sub_1', version: 1 }]);
  expect(await h.workflow.state('sub_1')).toBe('PUBLISHED');
  expect(await textsOf(h)).toEqual(['Receipt confirmed', 'In screening', 'Accepted', 'Posted']);
  expect(stored?.lastAppliedSeq).toEqual({ 1: 4 });
});

test('B retrying a message A already caught up on is a silent duplicate', async () => {
  const h = await started();
  h.b.history = HISTORY;
  await h.deliver(HISTORY[3]!);
  const response = await h.deliver(HISTORY[0]!);
  expect(response.status).toBe(200);
  expect(await textsOf(h)).toEqual(['Receipt confirmed', 'In screening', 'Accepted', 'Posted']);
});

test('a message with no gap is applied without asking B', async () => {
  const h = await screened();
  h.b.history = HISTORY;
  await h.deliver(HISTORY[2]!);
  expect(h.b.statusQueries).toEqual([]);
  expect(await h.workflow.state('sub_1')).toBe('RECEIPT_CONFIRMED');
  expect(await textsOf(h)).toEqual(['Receipt confirmed', 'In screening', 'Accepted']);
});

test('when B cannot answer, A applies the message alone as before', async () => {
  const h = await started();
  await h.deliver(HISTORY[3]!);
  expect(h.b.statusQueries).toHaveLength(1);
  expect(await h.workflow.state('sub_1')).toBe('PUBLISHED');
  expect(await textsOf(h)).toEqual(['Posted']);
});

test('a missed receipt, with B unable to answer, still lets posted publish', async () => {
  const h = await started();
  await h.deliver(HISTORY[1]!);
  await h.deliver(HISTORY[3]!);
  expect(await h.workflow.state('sub_1')).toBe('PUBLISHED');
  expect(await textsOf(h)).toEqual(['In screening', 'Posted']);
});

test('a missed receipt, with B unable to answer, still lets changes requested apply', async () => {
  const h = await started();
  const changes = message({ id: 'm3', type: 'changes_requested', seq: 3, data: { notes: 'More' } });
  await h.deliver(HISTORY[1]!);
  await h.deliver(changes);
  expect(await h.workflow.state('sub_1')).toBe('NEW_VERSION_REQUESTED');
  expect(await textsOf(h)).toEqual(['In screening', 'Changes requested']);
});

test('sync applies what A missed and flags nothing it already flagged', async () => {
  const h = createHarness({ actions: POSTED_WITHOUT_TRANSITION });
  await h.sender.submit(submitInput());
  await h.deliver(HISTORY[3]!);
  h.b.history = HISTORY;
  await h.sender.sync('sub_1');
  expect(await h.workflow.state('sub_1')).toBe('RECEIPT_CONFIRMED');
  expect(await textsOf(h)).toEqual([
    'posted cannot apply from PENDING',
    'Receipt confirmed',
    'In screening',
    'Accepted',
  ]);
});

test('sync with nothing missed changes nothing', async () => {
  const h = await screened();
  h.b.history = HISTORY.slice(0, 2);
  await h.sender.sync('sub_1');
  expect(await textsOf(h)).toEqual(['Receipt confirmed', 'In screening']);
});

test('sync changes nothing when B cannot answer', async () => {
  const h = await screened();
  await h.sender.sync('sub_1');
  expect(h.b.statusQueries).toHaveLength(1);
  expect(await textsOf(h)).toEqual(['Receipt confirmed', 'In screening']);
});

test('a message A already flagged is not flagged again when replayed', async () => {
  const h = await screened();
  const incomplete = message({ id: 'm3', type: 'posted', seq: 3, data: { doi: '10.1/x' } });
  const error = message({ id: 'm4', type: 'error', seq: 4, data: { message: 'disk full' } });
  await h.deliver(incomplete);
  h.b.history = [...HISTORY.slice(0, 2), incomplete, error];
  await h.deliver(error);
  const stored = await h.store.find('sub_1');
  expect(await textsOf(h)).toEqual([
    'Receipt confirmed',
    'In screening',
    'posted is missing data',
    'The receiver reported an error',
  ]);
  expect(stored?.lastAppliedSeq).toEqual({ 1: 4 });
});

test('sync does not ask a peer A has paused', async () => {
  const h = createHarness({ peerStatus: 'PAUSED' });
  await h.sender.submit(submitInput());
  h.b.history = HISTORY;
  await h.sender.sync('sub_1');
  expect(h.b.statusQueries).toEqual([]);
  expect(await h.workflow.state('sub_1')).toBe('PENDING');
});

test('a reply message for another submission is not applied', async () => {
  const h = await screened();
  h.b.history = [
    ...HISTORY.slice(0, 2),
    message({ id: 'x3', type: 'accepted', seq: 3, aRef: 'other' }),
  ];
  await h.sender.sync('sub_1');
  expect(await h.workflow.state('sub_1')).toBe('RECEIPT_CONFIRMED');
  expect(await textsOf(h)).toEqual(['Receipt confirmed', 'In screening']);
});

test('a message after one A refused is still applied when A catches up', async () => {
  const h = await screened();
  const incomplete = message({ id: 'm3', type: 'posted', seq: 3, data: { doi: '10.1/x' } });
  const changes = message({ id: 'm4', type: 'changes_requested', seq: 4, data: { notes: 'More' } });
  const error = message({ id: 'm5', type: 'error', seq: 5, data: { message: 'disk full' } });
  await h.deliver(incomplete);
  h.b.history = [...HISTORY.slice(0, 2), incomplete, changes, error];
  await h.deliver(error);
  const stored = await h.store.find('sub_1');
  expect(await textsOf(h)).toEqual([
    'Receipt confirmed',
    'In screening',
    'posted is missing data',
    'Changes requested',
    'The receiver reported an error',
  ]);
  expect(stored?.lastAppliedSeq).toEqual({ 1: 5 });
});
