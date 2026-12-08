import { expect, test } from 'bun:test';
import { JWKS_PATH, sha256Hex } from '@curvenote/scms-peer';
import { RECEIVER_WORKFLOW, REVISE_TRANSITION } from '../src/index.js';
import { A, B, createHarness, holdReads, submitBody, SUBMIT_URL } from './fixtures.js';

type Harness = ReturnType<typeof createHarness>;

async function bodyOf(response: Response): Promise<Record<string, unknown>> {
  return response.json();
}

async function accepted(h: Harness, body = submitBody(), key = 'k1') {
  const response = await h.submitAs(body, { key });
  const parsed = await bodyOf(response);
  return String(parsed.bId);
}

test('a new submission is stored as version 1 and started', async () => {
  const h = createHarness();
  const response = await h.submitAs(submitBody(), { key: 'k1' });
  const parsed = await bodyOf(response);
  const stored = await h.store.findByARef(A, 'sub_1');
  const state = await h.workflow.state('b_1');
  expect(response.status).toBe(202);
  expect(response.headers.get('content-type')).toBe('application/json');
  expect(parsed).toEqual({ bId: 'b_1', status: 'received' });
  expect(stored?.versions).toHaveLength(1);
  expect(stored?.versions[0]).toMatchObject({ version: 1, filesState: 'waiting' });
  expect(state).toBe('RECEIVED');
});

test('the same key and body answers the same bId and stores nothing more', async () => {
  const h = createHarness();
  const first = await accepted(h);
  const response = await h.submitAs(submitBody(), { key: 'k1' });
  const parsed = await bodyOf(response);
  const stored = await h.store.findByBId(first);
  expect(response.status).toBe(202);
  expect(parsed.bId).toBe(first);
  expect(stored?.versions).toHaveLength(1);
});

test('the same key with a different body is refused', async () => {
  const h = createHarness();
  await accepted(h);
  const response = await h.submitAs(submitBody({ metadata: { work: { title: 'Other' } } }), {
    key: 'k1',
  });
  const parsed = await bodyOf(response);
  expect(response.status).toBe(409);
  expect(parsed).toEqual({ error: 'idempotency-key-reused' });
});

test('the same key with a different body replaces files that failed', async () => {
  const h = createHarness();
  const bId = await accepted(h);
  const before = await h.store.findByBId(bId);
  await h.store.updateVersion(bId, { ...before!.versions[0]!, filesState: 'failed' });
  const files = [{ name: 'new.pdf', label: 'Manuscript', slot: 'manuscript', url: `${A}/files/2` }];
  const body = submitBody({ files });
  const response = await h.submitAs(body, { key: 'k1' });
  const after = await h.store.findByBId(bId);
  const version = after?.versions[0];
  const hash = await sha256Hex(body);
  expect(response.status).toBe(202);
  expect(version?.files).toEqual(files);
  expect(version?.filesState).toBe('waiting');
  expect(version?.bodyHash).toBe(hash);
});

test('a different body with the same key while files are fetching is refused', async () => {
  const h = createHarness();
  const bId = await accepted(h);
  const before = await h.store.findByBId(bId);
  await h.store.updateVersion(bId, { ...before!.versions[0]!, filesState: 'fetching' });
  const response = await h.submitAs(submitBody({ metadata: { work: { title: 'Other' } } }), {
    key: 'k1',
  });
  const parsed = await bodyOf(response);
  expect(response.status).toBe(409);
  expect(parsed).toEqual({ error: 'idempotency-key-reused' });
});

test('another peer using a key it did not create is refused and changes nothing', async () => {
  const h = createHarness();
  const bId = await accepted(h);
  const before = await h.store.findByBId(bId);
  await h.store.updateVersion(bId, { ...before!.versions[0]!, filesState: 'failed' });
  const other = submitBody({ metadata: { work: { title: 'Mine' } } });
  const response = await h.submitAs(other, { key: 'k1', from: 'other' });
  const parsed = await bodyOf(response);
  const after = await h.store.findByBId(bId);
  expect(response.status).toBe(409);
  expect(parsed).toEqual({ error: 'idempotency-key-reused' });
  expect(after?.versions[0]).toMatchObject({
    metadata: { work: { title: 'A paper' } },
    filesState: 'failed',
  });
});

test('another peer using the same body and key does not learn the bId', async () => {
  const h = createHarness();
  await accepted(h);
  const response = await h.submitAs(submitBody(), { key: 'k1', from: 'other' });
  const parsed = await bodyOf(response);
  expect(response.status).toBe(409);
  expect(parsed).toEqual({ error: 'idempotency-key-reused' });
});

test('a higher version of a submission waiting for changes is added', async () => {
  const h = createHarness();
  const bId = await accepted(h);
  await h.workflow.transition(bId, 'process');
  await h.workflow.transition(bId, 'start_screening');
  await h.workflow.transition(bId, 'request_changes');
  const response = await h.submitAs(submitBody({ version: 2 }), { key: 'k2' });
  const parsed = await bodyOf(response);
  const stored = await h.store.findByBId(bId);
  const state = await h.workflow.state(bId);
  expect(response.status).toBe(202);
  expect(parsed.bId).toBe(bId);
  expect(stored?.versions.map((item) => item.version)).toEqual([1, 2]);
  expect(state).toBe('RECEIVED');
});

test('a revision while B is screening is refused and stores nothing', async () => {
  const h = createHarness();
  const bId = await accepted(h);
  await h.workflow.transition(bId, 'process');
  await h.workflow.transition(bId, 'start_screening');
  const response = await h.submitAs(submitBody({ version: 2 }), { key: 'k2' });
  const parsed = await bodyOf(response);
  const stored = await h.store.findByBId(bId);
  expect(response.status).toBe(409);
  expect(parsed).toEqual({ error: 'revision-not-allowed' });
  expect(stored?.versions).toHaveLength(1);
});

test('a version that is not higher is refused', async () => {
  const h = createHarness();
  await accepted(h);
  const response = await h.submitAs(submitBody(), { key: 'k2' });
  const parsed = await bodyOf(response);
  expect(response.status).toBe(409);
  expect(parsed).toEqual({ error: 'version-not-higher' });
});

test('a workflow with its own revise transition accepts a revision from that state', async () => {
  const hold = { ...RECEIVER_WORKFLOW.transitions[0]!, name: 'hold', targetStateName: 'ON_HOLD' };
  const revise = RECEIVER_WORKFLOW.transitions.find((item) => item.name === REVISE_TRANSITION)!;
  const others = RECEIVER_WORKFLOW.transitions.filter((item) => item.name !== REVISE_TRANSITION);
  const workflow = {
    ...RECEIVER_WORKFLOW,
    states: {
      ...RECEIVER_WORKFLOW.states,
      ON_HOLD: { ...RECEIVER_WORKFLOW.states.RECEIVED!, name: 'ON_HOLD' },
    },
    transitions: [
      ...others,
      { ...hold, sourceStateName: 'RECEIVED' },
      { ...revise, sourceStateName: 'ON_HOLD' },
    ],
  };
  const h = createHarness({ workflow });
  const bId = await accepted(h);
  await h.workflow.transition(bId, 'hold');
  const response = await h.submitAs(submitBody({ version: 2 }), { key: 'k2' });
  const stored = await h.store.findByBId(bId);
  expect(response.status).toBe(202);
  expect(stored?.versions).toHaveLength(2);
});

test('two submits of version 1 with one key, both past the reads, create one submission', async () => {
  const h = createHarness({ wrapStore: (store) => holdReads(store, { readers: 2 }) });
  const [first, second] = await Promise.all([
    h.submitAs(submitBody(), { key: 'k1' }),
    h.submitAs(submitBody(), { key: 'k1' }),
  ]);
  const firstBody = await bodyOf(first);
  const secondBody = await bodyOf(second);
  const stored = await h.store.findByARef(A, 'sub_1');
  expect(first.status).toBe(202);
  expect(second.status).toBe(202);
  expect(firstBody.bId).toBe(secondBody.bId);
  expect(stored?.bId).toBe(firstBody.bId);
  expect(stored?.versions).toHaveLength(1);
});

test('two submits of version 1 with different keys give one 202 and one 409', async () => {
  const h = createHarness({ wrapStore: (store) => holdReads(store, { readers: 2 }) });
  const responses = await Promise.all([
    h.submitAs(submitBody(), { key: 'k1' }),
    h.submitAs(submitBody(), { key: 'k2' }),
  ]);
  const stored = await h.store.findByARef(A, 'sub_1');
  expect(responses.map((response) => response.status).sort()).toEqual([202, 409]);
  expect(stored?.versions).toHaveLength(1);
});

test('versions 1 and 2 of a new submission started together make one submission', async () => {
  // Version 1 must reach the read first so it writes first; checking each signature takes
  // a varying time, so starting both at once would leave the order to chance.
  let firstAtRead: () => void = () => {};
  const firstRead = new Promise<void>((resolve) => {
    firstAtRead = resolve;
  });
  const h = createHarness({
    wrapStore: (store) => {
      const held = holdReads(store, { readers: 2 });
      return {
        ...held,
        findByARef: (peerOrigin, aRef) => {
          firstAtRead();
          return held.findByARef(peerOrigin, aRef);
        },
      };
    },
  });
  const pending = h.submitAs(submitBody(), { key: 'k1' });
  await firstRead;
  const [first, second] = await Promise.all([
    pending,
    h.submitAs(submitBody({ version: 2 }), { key: 'k2' }),
  ]);
  const firstBody = await bodyOf(first);
  const secondBody = await bodyOf(second);
  const stored = await h.store.findByARef(A, 'sub_1');
  const orphan = await h.workflow.state('b_2');
  const missing = await h.store.findByBId('b_2');
  expect(first.status).toBe(202);
  expect(second.status).toBe(409);
  expect(secondBody).toEqual({ error: 'revision-not-allowed' });
  expect(firstBody.bId).toBe(stored?.bId);
  expect(stored?.versions.map((item) => item.version)).toEqual([1]);
  expect(orphan).toBeNull();
  expect(missing).toBeNull();
});

test('two racing revisions with different keys add only one version', async () => {
  const revise = RECEIVER_WORKFLOW.transitions.find((item) => item.name === REVISE_TRANSITION)!;
  const others = RECEIVER_WORKFLOW.transitions.filter((item) => item.name !== REVISE_TRANSITION);
  const workflow = {
    ...RECEIVER_WORKFLOW,
    transitions: [...others, { ...revise, sourceStateName: null }],
  };
  const h = createHarness({
    workflow,
    wrapStore: (store) => holdReads(store, { readers: 2, skip: 1 }),
  });
  const bId = await accepted(h);
  const responses = await Promise.all([
    h.submitAs(submitBody({ version: 2 }), { key: 'k2' }),
    h.submitAs(submitBody({ version: 2 }), { key: 'k3' }),
  ]);
  const stored = await h.store.findByBId(bId);
  expect(responses.map((response) => response.status).sort()).toEqual([202, 409]);
  expect(stored?.versions.map((item) => item.version)).toEqual([1, 2]);
});

test('a submit without an Idempotency-Key is refused', async () => {
  const h = createHarness();
  const request = await h.sign(submitBody(), {});
  const response = await h.receiver.handle(request);
  const parsed = await bodyOf(response);
  expect(response.status).toBe(400);
  expect(parsed).toEqual({ issues: ['Idempotency-Key header is required'] });
});

test('a body that does not parse is refused with the issues', async () => {
  const h = createHarness();
  const response = await h.submitAs(submitBody({ files: [] }), { key: 'k1' });
  const parsed = await bodyOf(response);
  expect(response.status).toBe(400);
  expect(parsed).toEqual({ issues: ['files must have at least one file'] });
});

test('a file url that is not a web link is refused with 400', async () => {
  const h = createHarness();
  const files = [
    { name: 'paper.pdf', label: 'Manuscript', slot: 'manuscript', url: 'ftp://a.example/files/1' },
  ];
  const response = await h.submitAs(submitBody({ files }), { key: 'k1' });
  const parsed = await bodyOf(response);
  expect(response.status).toBe(400);
  expect(parsed).toEqual({
    issues: ['file url must be an https link (http only on localhost) without credentials'],
  });
});

test('a body without the work title is refused with 400 and stores nothing', async () => {
  const h = createHarness();
  const body = submitBody({ metadata: { form: { category: 'Neuroscience' } } });
  const response = await h.submitAs(body, { key: 'k1' });
  const parsed = await bodyOf(response);
  const stored = await h.store.findByKey('k1');
  expect(response.status).toBe(400);
  expect(parsed).toEqual({ issues: ['work.title is required'] });
  expect(stored).toBeNull();
});

test('a body that is not JSON is refused', async () => {
  const h = createHarness();
  const response = await h.submitAs('not json', { key: 'k1' });
  expect(response.status).toBe(400);
});

test('a paused peer gets 403', async () => {
  const h = createHarness({ peerStatus: 'PAUSED' });
  const response = await h.submitAs(submitBody(), { key: 'k1' });
  const parsed = await bodyOf(response);
  expect(response.status).toBe(403);
  expect(parsed).toEqual({ error: 'peer-not-active' });
});

test('a note from an origin that is not a partner gets 401 not-trusted', async () => {
  const h = createHarness();
  const response = await h.submitAs(submitBody(), { key: 'k1', from: 'stranger' });
  const parsed = await bodyOf(response);
  expect(response.status).toBe(401);
  expect(parsed).toEqual({ error: 'not-trusted' });
});

test('a tampered body gets 401', async () => {
  const h = createHarness();
  const signed = await h.sign(submitBody(), { 'idempotency-key': 'k1' });
  const tampered = new Request(SUBMIT_URL, {
    method: 'POST',
    headers: signed.headers,
    body: submitBody({ aRef: 'other' }),
  });
  const response = await h.receiver.handle(tampered);
  const parsed = await bodyOf(response);
  expect(response.status).toBe(401);
  expect(parsed).toEqual({ error: 'body-mismatch' });
});

test('the key set is served at the jwks path', async () => {
  const h = createHarness();
  const response = await h.receiver.handle(new Request(`${B}${JWKS_PATH}`));
  const parsed = await bodyOf(response);
  expect(response.status).toBe(200);
  expect(parsed).toEqual({ keys: [expect.objectContaining({ kid: `fake-${B}` })] });
});

test('an unknown path gets 404', async () => {
  const h = createHarness();
  const response = await h.receiver.handle(new Request(`${B}/v1/peer/nothing`));
  expect(response.status).toBe(404);
});
