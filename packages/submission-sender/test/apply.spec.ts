import { expect, test } from 'bun:test';
import { createHarness, message, POSTED_WITHOUT_TRANSITION, submitInput } from './fixtures.js';

async function started() {
  const h = createHarness();
  await h.sender.submit(submitInput());
  return h;
}

async function notesOf(h: Awaited<ReturnType<typeof started>>) {
  const stored = await h.store.find('sub_1');
  return stored?.notes ?? [];
}

test('a message type that is not one of the eight is flagged', async () => {
  const h = await started();
  await h.deliver(message({ type: 'bogus' }));
  const notes = await notesOf(h);
  expect(notes).toEqual([
    expect.objectContaining({ text: 'Unknown message bogus', flagged: true }),
  ]);
});

test('a message missing data is flagged with the issues and the seq is not taken', async () => {
  const h = await started();
  const response = await h.deliver(message({ type: 'posted', seq: 3, data: { doi: '10.1/x' } }));
  const body = await response.json();
  const stored = await h.store.find('sub_1');
  expect(stored?.notes).toEqual([
    expect.objectContaining({
      text: 'posted is missing data',
      detail: 'posted needs url',
      flagged: true,
    }),
  ]);
  expect(response.status).toBe(200);
  expect(body).toEqual({ id: 'msg_1' });
  expect(stored?.lastAppliedSeq).toEqual({});
  const state = await h.workflow.state('sub_1');
  expect(state).toBe('PENDING');
});

test('a version above the current one is flagged', async () => {
  const h = await started();
  await h.deliver(message({ version: 2 }));
  const notes = await notesOf(h);
  expect(notes).toEqual([
    expect.objectContaining({
      version: 2,
      text: 'Message for version 2, which was never sent',
      flagged: true,
    }),
  ]);
});

test('a version below the current one is noted as late and not applied', async () => {
  const h = await started();
  await h.sender.submit(submitInput({ version: 2, versionId: 'ver_2' }));
  await h.deliver(message({ type: 'accepted', version: 1 }));
  const notes = await notesOf(h);
  expect(notes).toEqual([
    expect.objectContaining({ version: 1, text: 'Late accepted, not applied', flagged: false }),
  ]);
  const state = await h.workflow.state('sub_1');
  expect(state).toBe('PENDING');
});

test('a seq at or below the last applied one is noted as out of order', async () => {
  const h = await started();
  await h.deliver(message({ id: 'm1', type: 'in_screening', seq: 2 }));
  await h.deliver(message({ id: 'm2', type: 'accepted', seq: 2 }));
  const notes = await notesOf(h);
  expect(notes.map((note) => note.text)).toEqual([
    'In screening',
    'Out of order accepted, not applied',
  ]);
  const state = await h.workflow.state('sub_1');
  expect(state).toBe('PENDING');
});

test('a transition that fails is flagged and the seq is not taken', async () => {
  const h = createHarness({ actions: POSTED_WITHOUT_TRANSITION });
  await h.sender.submit(submitInput());
  await h.deliver(message({ id: 'm2', type: 'in_screening', seq: 3 }));
  const response = await h.deliver(
    message({ id: 'm3', type: 'posted', seq: 4, data: { doi: '10.1/x', url: 'https://x' } }),
  );
  await h.deliver(message({ id: 'm4', type: 'accepted', seq: 2 }));
  const stored = await h.store.find('sub_1');
  expect(response.status).toBe(200);
  expect(stored?.notes.map((note) => note.text)).toEqual([
    'In screening',
    'posted cannot apply from PENDING',
    'Out of order accepted, not applied',
  ]);
  expect(stored?.notes[1]?.flagged).toBe(true);
  expect(stored?.lastAppliedSeq).toEqual({ 1: 3 });
});

test('actions run in order: a transition, its note with detail, and the seq', async () => {
  const h = await started();
  await h.deliver(message({ id: 'm1', type: 'received', seq: 1 }));
  await h.deliver(
    message({ id: 'm2', type: 'posted', seq: 2, data: { doi: '10.1/x', url: 'https://x' } }),
  );
  const stored = await h.store.find('sub_1');
  const state = await h.workflow.state('sub_1');
  expect(state).toBe('PUBLISHED');
  expect(stored?.notes.map((note) => [note.text, note.detail, note.flagged])).toEqual([
    ['Receipt confirmed', null, false],
    ['Posted', '10.1/x https://x', false],
  ]);
  expect(stored?.notes[0]?.at).toBe('2023-11-14T22:13:20.000Z');
  expect(stored?.lastAppliedSeq).toEqual({ 1: 2 });
});

test('a received message confirms receipt, and an error is flagged', async () => {
  const h = await started();
  await h.deliver(message({ id: 'm1', type: 'received', seq: 1 }));
  await h.deliver(message({ id: 'm2', type: 'error', seq: 2, data: { message: 'disk full' } }));
  const stored = await h.store.find('sub_1');
  expect(stored?.notes).toEqual([
    expect.objectContaining({ text: 'Receipt confirmed', flagged: false }),
    expect.objectContaining({
      text: 'The receiver reported an error',
      detail: 'disk full',
      flagged: true,
    }),
  ]);
  const state = await h.workflow.state('sub_1');
  expect(state).toBe('RECEIPT_CONFIRMED');
});

test('a transition carries the text of the message and its data', async () => {
  const h = await started();
  const data = {
    doi: '10.1101/2026.11.24.000001',
    url: 'https://preprints.example/content/10.1101/2026.11.24.000001',
  };
  await h.deliver(message({ id: 'm1', type: 'received', seq: 1 }));
  await h.deliver(message({ id: 'm2', type: 'posted', seq: 2, data }));
  expect(h.workflowCalls.at(-1)).toEqual({
    ref: 'sub_1',
    name: 'publish',
    context: {
      note: `${data.doi} ${data.url}`,
      data,
      order: { version: 1, seq: 2 },
    },
  });
});

test('a transition the workflow calls stale is noted as out of order and not flagged', async () => {
  const h = createHarness({ transitionStale: true });
  await h.sender.submit(submitInput());
  await h.deliver(message({ id: 'm1', type: 'received', seq: 1 }));
  const stored = await h.store.find('sub_1');
  expect(stored?.notes).toEqual([
    expect.objectContaining({ text: 'Out of order received, not applied', flagged: false }),
  ]);
  expect(stored?.lastAppliedSeq).toEqual({});
});
