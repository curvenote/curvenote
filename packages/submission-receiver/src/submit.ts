import {
  authorizeRequest,
  parseSubmitBody,
  refusalForCaller,
  SENDER_INTEGRATION,
  sha256Hex,
  type SubmitBody,
  type SubmitAccepted,
} from '@curvenote/scms-peer';
import { json, parseJson } from './json.js';
import { enqueueStatus } from './outbox.js';
import type { ReceiverDeps } from './receiver.js';
import type { ReceivedSubmission, ReceivedVersion } from './store.js';
import { applyTransition } from './transition.js';
import { latestVersion } from './versions.js';
import { REVISE_TRANSITION } from './workflow.js';

type Incoming = { key: string; bodyHash: string; body: SubmitBody; peerOrigin: string };

type Known = { submission: ReceivedSubmission; version: ReceivedVersion };

function accepted(bId: string): Response {
  const body: SubmitAccepted = { bId, status: 'received' };
  return json(body, 202);
}

function refused(error: string): Response {
  return json({ error }, 409);
}

function toVersion({ key, bodyHash, body }: Incoming): ReceivedVersion {
  return {
    version: body.version,
    idempotencyKey: key,
    bodyHash,
    metadata: body.metadata,
    files: body.files,
    filesState: 'waiting',
  };
}

async function answerKnown(
  { known, incoming }: { known: Known; incoming: Incoming },
  deps: ReceiverDeps,
): Promise<Response> {
  const { submission, version } = known;
  if (submission.peerOrigin !== incoming.peerOrigin) {
    return refused('idempotency-key-reused');
  }
  if (version.bodyHash === incoming.bodyHash) {
    return accepted(submission.bId);
  }
  if (version.filesState !== 'failed') {
    return refused('idempotency-key-reused');
  }
  await deps.store.updateVersion(submission.bId, {
    ...toVersion(incoming),
    version: version.version,
  });
  return accepted(submission.bId);
}

async function afterLostWrite(incoming: Incoming, deps: ReceiverDeps): Promise<Response> {
  const known = await deps.store.findByKey(incoming.key);
  if (known) {
    return answerKnown({ known, incoming }, deps);
  }
  const existing = await deps.store.findByARef(incoming.peerOrigin, incoming.body.aRef);
  if (existing) {
    return addRevision({ existing, incoming }, deps);
  }
  throw new Error('The store refused a version it does not hold');
}

async function createSubmission(incoming: Incoming, deps: ReceiverDeps): Promise<Response> {
  const { aRef } = incoming.body;
  const head = { bId: deps.context.newId('b'), aRef, peerOrigin: incoming.peerOrigin };
  const added = await deps.store.addVersion(head, toVersion(incoming));
  if (!added) {
    return afterLostWrite(incoming, deps);
  }
  await deps.workflow.start(head.bId);
  return accepted(head.bId);
}

async function addRevision(
  { existing, incoming }: { existing: ReceivedSubmission; incoming: Incoming },
  deps: ReceiverDeps,
): Promise<Response> {
  const latest = latestVersion(existing);
  if (latest && incoming.body.version <= latest.version) {
    return refused('version-not-higher');
  }
  const applied = await applyTransition(deps, { bId: existing.bId, transition: REVISE_TRANSITION });
  if (!applied.ok) {
    return afterRefusedRevision(incoming, deps);
  }
  const added = await deps.store.addVersion(existing, toVersion(incoming));
  if (!added) {
    return afterLostWrite(incoming, deps);
  }
  if (applied.type) {
    const version = incoming.body.version;
    await enqueueStatus(deps, { submission: existing, version, type: applied.type, data: {} });
  }
  return accepted(existing.bId);
}

async function afterRefusedRevision(incoming: Incoming, deps: ReceiverDeps): Promise<Response> {
  const known = await deps.store.findByKey(incoming.key);
  if (known) {
    return answerKnown({ known, incoming }, deps);
  }
  return refused('revision-not-allowed');
}

export async function handleSubmit(request: Request, deps: ReceiverDeps): Promise<Response> {
  const auth = await authorizeRequest(request, {
    context: deps.context,
    integration: SENDER_INTEGRATION,
  });
  if (!auth.ok) {
    const refusal = refusalForCaller(auth);
    return json({ error: refusal.reason }, refusal.status);
  }
  const key = request.headers.get('idempotency-key');
  if (!key) {
    return json({ issues: ['Idempotency-Key header is required'] }, 400);
  }
  const parsed = parseSubmitBody(parseJson(auth.body), deps.context.origin);
  if (!parsed.ok) {
    return json({ issues: parsed.issues }, 400);
  }
  const bodyHash = await sha256Hex(auth.body);
  const incoming: Incoming = { key, bodyHash, body: parsed.value, peerOrigin: auth.peer.origin };
  const known = await deps.store.findByKey(key);
  if (known) {
    return answerKnown({ known, incoming }, deps);
  }
  const existing = await deps.store.findByARef(incoming.peerOrigin, parsed.value.aRef);
  if (!existing) {
    return createSubmission(incoming, deps);
  }
  return addRevision({ existing, incoming }, deps);
}
