import { createSignedRequest, SUBMIT_PATH, trySend } from '@curvenote/scms-peer';
import { addNote } from './notes.js';
import type { SenderDeps, SubmitInput, SubmitOutcome } from './sender.js';
import type { SentSubmission } from './store.js';

async function begin(deps: SenderDeps, input: SubmitInput): Promise<void> {
  const { aRef, version } = input;
  const existing = await deps.store.find(aRef);
  if (!existing) {
    await deps.workflow.start(aRef);
    await deps.store.save({
      aRef,
      bId: null,
      currentVersion: version,
      lastAppliedSeq: {},
      notes: [],
    });
    return;
  }
  if (version > existing.currentVersion) {
    // A new version starts again in A's workflow, waiting on B as version 1 did.
    await deps.workflow.start(aRef);
    await deps.store.save({ ...existing, currentVersion: version });
  }
}

async function acceptedBId(response: Response): Promise<string | null> {
  try {
    const parsed: { bId?: unknown } = await response.json();
    return typeof parsed.bId === 'string' ? parsed.bId : null;
  } catch {
    return null;
  }
}

async function refusalReason(response: Response | null): Promise<string | null> {
  if (!response) {
    return null;
  }
  try {
    const parsed: { error?: unknown } = await response.json();
    return typeof parsed.error === 'string' ? parsed.error : null;
  } catch {
    return null;
  }
}

export function submitBody(input: SubmitInput): string {
  const { aRef, version, metadata, files } = input;
  return JSON.stringify({ aRef, version, metadata, files });
}

async function request(deps: SenderDeps, input: SubmitInput): Promise<Request> {
  return createSignedRequest(`${deps.receiverOrigin}${SUBMIT_PATH}`, submitBody(input), {
    context: deps.context,
    audience: deps.receiverOrigin,
    headers: { 'Idempotency-Key': input.versionId },
  });
}

async function latest(deps: SenderDeps, aRef: string): Promise<SentSubmission> {
  const found = await deps.store.find(aRef);
  if (!found) {
    throw new Error(`Submission ${aRef} is missing`);
  }
  return found;
}

export async function submit(deps: SenderDeps, input: SubmitInput): Promise<SubmitOutcome> {
  await begin(deps, input);
  const signed = await request(deps, input);
  const response = await trySend(deps.context.transport, signed);
  const submission = await latest(deps, input.aRef);
  let bId: string | null = null;
  if (response?.status === 202) {
    bId = await acceptedBId(response);
  }
  if (bId) {
    await deps.store.save({ ...submission, bId });
    return { ok: true, bId };
  }
  const status = response?.status ?? null;
  const reason = await refusalReason(response);
  const note = {
    version: input.version,
    text: `Version ${input.version} could not be sent`,
    detail: status === null ? 'No answer' : String(status),
    flagged: true,
  };
  await deps.store.save(addNote(submission, deps.context.clock, note));
  return { ok: false, status, reason };
}
