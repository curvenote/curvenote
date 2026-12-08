import { expect, test } from 'bun:test';
import { DEFAULT_TRANSITION_MESSAGES, REVISE_TRANSITION } from '../src/index.js';
import { createHarness, holdReads, recordingTransaction, submitBody } from './fixtures.js';

type Harness = ReturnType<typeof createHarness>;

async function screening(h: Harness): Promise<string> {
  const bId = await h.submit();
  await h.receiver.fetchFiles(bId);
  await h.receiver.transition({ bId, transition: 'process' });
  await h.receiver.transition({ bId, transition: 'start_screening' });
  return bId;
}

async function changesRequested(h: Harness): Promise<string> {
  const bId = await screening(h);
  await h.receiver.transition({ bId, transition: 'request_changes', data: { notes: 'Fix it' } });
  return bId;
}

test('accept from IN_SCREENING moves B and sends accepted with the next seq', async () => {
  const h = createHarness();
  const bId = await screening(h);
  const outcome = await h.receiver.transition({ bId, transition: 'accept' });
  const state = await h.workflow.state(bId);
  expect(outcome).toEqual({ ok: true, state: 'ACCEPTED' });
  expect(state).toBe('ACCEPTED');
  expect(h.a.webhooks.map((item) => [item.message.type, item.message.seq])).toEqual([
    ['received', 1],
    ['in_screening', 2],
    ['accepted', 3],
  ]);
});

test('a status change and its message share one transaction, and the message goes after it', async () => {
  const calls: string[] = [];
  const h: Harness = createHarness({ transaction: recordingTransaction(() => h, calls) });
  const bId = await screening(h);
  calls.length = 0;
  await h.receiver.transition({ bId, transition: 'accept' });
  expect(calls).toEqual(['begin', 'transition accept', 'enqueue accepted', 'commit with 2 sent']);
  expect(h.a.webhooks.map((item) => item.message.type)).toEqual([
    'received',
    'in_screening',
    'accepted',
  ]);
});

test('request_changes without notes returns the issue and leaves B screening', async () => {
  const h = createHarness();
  const bId = await screening(h);
  const outcome = await h.receiver.transition({ bId, transition: 'request_changes' });
  const state = await h.workflow.state(bId);
  const outbox = await h.store.outbox();
  expect(outcome).toEqual({ ok: false, issues: ['changes_requested needs notes'] });
  expect(state).toBe('IN_SCREENING');
  expect(outbox).toHaveLength(2);
});

test('the data of a transition travels in its message', async () => {
  const h = createHarness();
  await changesRequested(h);
  const last = h.a.webhooks.at(-1)?.message;
  expect(last).toMatchObject({ type: 'changes_requested', data: { notes: 'Fix it' } });
});

test('accept from RECEIVED is refused and enqueues nothing', async () => {
  const h = createHarness();
  const bId = await h.submit();
  const outcome = await h.receiver.transition({ bId, transition: 'accept' });
  const outbox = await h.store.outbox();
  expect(outcome).toEqual({ ok: false, issues: ['accept cannot run from RECEIVED'] });
  expect(outbox).toEqual([]);
});

test('a transition mapped to no message moves B and sends nothing', async () => {
  const messages = { ...DEFAULT_TRANSITION_MESSAGES, start_screening: null };
  const h = createHarness({ messages });
  const bId = await h.submit();
  await h.receiver.transition({ bId, transition: 'process' });
  const outcome = await h.receiver.transition({ bId, transition: 'start_screening' });
  const outbox = await h.store.outbox();
  expect(outcome).toEqual({ ok: true, state: 'IN_SCREENING' });
  expect(outbox).toEqual([]);
});

test('a revision answers 202 first and sends the mapped message on the next flush', async () => {
  const messages = { ...DEFAULT_TRANSITION_MESSAGES, [REVISE_TRANSITION]: 'in_screening' as const };
  const h = createHarness({ messages });
  const bId = await changesRequested(h);
  const response = await h.submitAs(submitBody({ version: 2 }), { key: 'k2' });
  const outbox = await h.store.outbox();
  const pending = outbox.filter((entry) => entry.state === 'pending');
  expect(response.status).toBe(202);
  expect(h.a.webhooks).toHaveLength(3);
  expect(pending.map((entry) => [entry.message.type, entry.message.version])).toEqual([
    ['in_screening', 2],
  ]);
  await h.receiver.flush();
  const last = h.a.webhooks.at(-1)?.message;
  expect(last).toMatchObject({ type: 'in_screening', bId, version: 2, seq: 1 });
});

test('a refused revision sends nothing', async () => {
  const messages = { ...DEFAULT_TRANSITION_MESSAGES, [REVISE_TRANSITION]: 'in_screening' as const };
  const h = createHarness({ messages });
  await screening(h);
  const response = await h.submitAs(submitBody({ version: 2 }), { key: 'k2' });
  expect(response.status).toBe(409);
  expect(h.a.webhooks).toHaveLength(2);
});

test('two revisions with one key racing both answer the same bId and store version 2 once', async () => {
  const h = createHarness({ wrapStore: (store) => holdReads(store, { readers: 2, skip: 1 }) });
  const bId = await changesRequested(h);
  const body = submitBody({ version: 2 });
  const [first, second] = await Promise.all([
    h.submitAs(body, { key: 'k2' }),
    h.submitAs(body, { key: 'k2' }),
  ]);
  const firstBody: { bId: string } = await first.json();
  const secondBody: { bId: string } = await second.json();
  const stored = await h.store.findByBId(bId);
  expect([first.status, second.status]).toEqual([202, 202]);
  expect([firstBody.bId, secondBody.bId]).toEqual([bId, bId]);
  expect(stored?.versions.map((item) => item.version)).toEqual([1, 2]);
});

test('a transition reaches the workflow with its data, and its notes as the note', async () => {
  const h = createHarness();
  const bId = await screening(h);
  await h.receiver.transition({
    bId,
    transition: 'request_changes',
    data: { notes: 'Add the ethics statement' },
  });
  expect(h.workflowCalls.at(-1)).toEqual({
    ref: bId,
    name: 'request_changes',
    context: {
      note: 'Add the ethics statement',
      data: { notes: 'Add the ethics statement' },
    },
  });
});

test('a rejection reaches the workflow with its reason as the note', async () => {
  const h = createHarness();
  const bId = await screening(h);
  await h.receiver.transition({ bId, transition: 'reject', data: { reason: 'Out of scope' } });
  expect(h.workflowCalls.at(-1)?.context?.note).toBe('Out of scope');
});

test('a posting reaches the workflow with its DOI and link as the note', async () => {
  const h = createHarness();
  const bId = await screening(h);
  await h.receiver.transition({ bId, transition: 'accept' });
  const data = { doi: '10.1101/2026.11.24', url: 'https://example.org/p/1' };
  await h.receiver.transition({ bId, transition: 'post', data });
  expect(h.workflowCalls.at(-1)?.context?.note).toBe('10.1101/2026.11.24 https://example.org/p/1');
});

test('a transition mapped to no message reaches the workflow with no note', async () => {
  const h = createHarness();
  const bId = await h.submit();
  await h.receiver.transition({ bId, transition: 'process', data: { notes: 'Not sent' } });
  expect(h.workflowCalls.at(-1)?.context?.note).toBeNull();
});
