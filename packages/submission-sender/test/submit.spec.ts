import { expect, test } from 'bun:test';
import { submitBody } from '../src/index.js';
import { createHarness, message, submitInput } from './fixtures.js';

test('submit posts one signed request with the idempotency key and stores bId', async () => {
  const h = createHarness();
  const outcome = await h.sender.submit(submitInput());
  const stored = await h.store.find('sub_1');
  const [sent] = h.b.submissions;
  expect(outcome).toEqual({ ok: true, bId: 'b_1' });
  expect(h.b.submissions).toHaveLength(1);
  expect(sent?.path).toBe('/v1/peer/submission-receiver/submissions');
  expect(sent?.key).toBe('ver_1');
  expect(JSON.parse(sent?.body ?? '')).toEqual({
    aRef: 'sub_1',
    version: 1,
    metadata: { work: { title: 'A paper' } },
    files: submitInput().files,
  });
  expect(stored).toMatchObject({ bId: 'b_1', currentVersion: 1, notes: [] });
  const state = await h.workflow.state('sub_1');
  expect(state).toBe('PENDING');
});

test('a 409 answers its status after one attempt and leaves a flagged note', async () => {
  const h = createHarness();
  h.b.submitStatus = 409;
  const outcome = await h.sender.submit(submitInput());
  const stored = await h.store.find('sub_1');
  expect(outcome).toEqual({ ok: false, status: 409, reason: null });
  expect(h.b.submissions).toHaveLength(1);
  expect(stored?.bId).toBeNull();
  expect(stored?.notes).toEqual([
    {
      version: 1,
      at: '2023-11-14T22:13:20.000Z',
      text: 'Version 1 could not be sent',
      detail: '409',
      flagged: true,
    },
  ]);
});

test('a thrown transport answers no status and notes that there was no answer', async () => {
  const h = createHarness({ throwOnSend: true });
  const outcome = await h.sender.submit(submitInput());
  const stored = await h.store.find('sub_1');
  expect(outcome).toEqual({ ok: false, status: null, reason: null });
  expect(stored?.notes[0]).toMatchObject({
    text: 'Version 1 could not be sent',
    detail: 'No answer',
  });
});

test('a second submit with the same versionId sends the same key and starts once', async () => {
  const h = createHarness();
  await h.sender.submit(submitInput());
  await h.sender.submit(submitInput());
  expect(h.b.submissions.map((item) => item.key)).toEqual(['ver_1', 'ver_1']);
  expect(h.starts()).toBe(1);
});

test('a submit for a higher version moves currentVersion before sending', async () => {
  const h = createHarness();
  await h.sender.submit(submitInput());
  await h.sender.submit(submitInput({ version: 2, versionId: 'ver_2' }));
  const stored = await h.store.find('sub_1');
  expect(stored?.currentVersion).toBe(2);
  expect(h.b.submissions.map((item) => item.key)).toEqual(['ver_1', 'ver_2']);
});

test('a new version puts A back in PENDING until B confirms receipt of it', async () => {
  const h = createHarness();
  await h.sender.submit(submitInput());
  await h.deliver(message({ id: 'm1', type: 'received', seq: 1 }));
  await h.deliver(
    message({ id: 'm2', type: 'changes_requested', seq: 2, data: { notes: 'More' } }),
  );
  expect(await h.workflow.state('sub_1')).toBe('NEW_VERSION_REQUESTED');
  await h.sender.submit(submitInput({ version: 2, versionId: 'ver_2' }));
  expect(await h.workflow.state('sub_1')).toBe('PENDING');
  await h.deliver(message({ id: 'm3', type: 'received', version: 2, seq: 1 }));
  const stored = await h.store.find('sub_1');
  expect(await h.workflow.state('sub_1')).toBe('RECEIPT_CONFIRMED');
  expect(stored?.notes.at(-1)).toMatchObject({ version: 2, text: 'Receipt confirmed' });
});

test('a refusal with an error code answers it as the reason', async () => {
  const h = createHarness();
  h.b.submitStatus = 409;
  h.b.submitError = 'revision-not-allowed';
  const outcome = await h.sender.submit(submitInput());
  expect(outcome).toEqual({ ok: false, status: 409, reason: 'revision-not-allowed' });
});

test('the body sent is the text submitBody gives for the same input', async () => {
  const h = createHarness();
  await h.sender.submit(submitInput());
  const [sent] = h.b.submissions;
  expect(sent?.body).toBe(submitBody(submitInput()));
});
