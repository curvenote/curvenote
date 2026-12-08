import {
  isMessageType,
  messageDataIssues,
  messageDetail,
  type MessageType,
} from '@curvenote/scms-peer';
import { enqueueStatus, flush } from './outbox.js';
import type { ReceiverDeps, TransitionEvent, TransitionOutcome } from './receiver.js';
import { inTransaction } from './transaction.js';
import { latestVersion } from './versions.js';

type Applied =
  { ok: true; state: string; type: MessageType | null } | { ok: false; issues: string[] };

function messageFor(deps: ReceiverDeps, transition: string): MessageType | null {
  const type = deps.messages[transition];
  if (typeof type === 'string' && isMessageType(type)) {
    return type;
  }
  return null;
}

export async function applyTransition(
  deps: ReceiverDeps,
  event: TransitionEvent,
): Promise<Applied> {
  const { bId, transition } = event;
  const type = messageFor(deps, transition);
  if (type) {
    const issues = messageDataIssues(type, event.data ?? {});
    if (issues.length > 0) {
      return { ok: false, issues };
    }
  }
  const data = event.data ?? {};
  const result = await deps.workflow.transition(bId, transition, {
    note: type ? messageDetail({ type, data }) : null,
    data,
  });
  if (!result.ok) {
    const state = await deps.workflow.state(bId);
    return { ok: false, issues: [`${transition} cannot run from ${state}`] };
  }
  return { ok: true, state: result.state, type };
}

async function report(
  deps: ReceiverDeps,
  event: TransitionEvent,
  type: MessageType,
): Promise<void> {
  const submission = await deps.store.findByBId(event.bId);
  if (!submission) {
    return;
  }
  const latest = latestVersion(submission);
  if (!latest) {
    return;
  }
  const data = event.data ?? {};
  await enqueueStatus(deps, { submission, version: latest.version, type, data });
}

async function applyAndReport(deps: ReceiverDeps, event: TransitionEvent): Promise<Applied> {
  const applied = await applyTransition(deps, event);
  if (applied.ok && applied.type) {
    await report(deps, event, applied.type);
  }
  return applied;
}

export async function runTransition(
  deps: ReceiverDeps,
  event: TransitionEvent,
): Promise<TransitionOutcome> {
  const applied = await inTransaction(deps, (scoped) => applyAndReport(scoped, event));
  if (!applied.ok) {
    return applied;
  }
  if (applied.type) {
    await flush(deps);
  }
  return { ok: true, state: applied.state };
}
