import { isMessageType, messageDataIssues, messageDetail } from '@curvenote/scms-peer';
import type { MessageType, StatusMessage } from '@curvenote/scms-peer';
import { addNote, type NoteInput } from './notes.js';
import type { SenderDeps } from './sender.js';
import type { SentSubmission } from './store.js';

type Refusal = NoteInput;

export function lastApplied(submission: SentSubmission, version: number): number {
  return submission.lastAppliedSeq[version] ?? 0;
}

function refusal(
  submission: SentSubmission,
  message: StatusMessage,
  type: MessageType,
): Refusal | null {
  const { version, seq, data } = message;
  const issues = messageDataIssues(type, data);
  if (issues.length > 0) {
    return { version, text: `${type} is missing data`, detail: issues.join('; '), flagged: true };
  }
  if (version > submission.currentVersion) {
    return { version, text: `Message for version ${version}, which was never sent`, flagged: true };
  }
  if (version < submission.currentVersion) {
    return { version, text: `Late ${type}, not applied` };
  }
  if (seq <= lastApplied(submission, version)) {
    return { version, text: `Out of order ${type}, not applied` };
  }
  return null;
}

export async function applyMessage(
  deps: SenderDeps,
  submission: SentSubmission,
  message: StatusMessage,
): Promise<SentSubmission> {
  const { clock } = deps.context;
  const { version, seq, type } = message;
  if (!isMessageType(type)) {
    return addNote(submission, clock, { version, text: `Unknown message ${type}`, flagged: true });
  }
  const refused = refusal(submission, message, type);
  if (refused) {
    return addNote(submission, clock, refused);
  }
  const action = deps.actions[type];
  const detail = messageDetail(message);
  let next = submission;
  if (action.kind === 'transition') {
    const context = { note: detail, data: message.data, order: { version, seq } };
    const result = await deps.workflow.transition(submission.aRef, action.transition, context);
    if (!result.ok && result.reason === 'stale') {
      return addNote(submission, clock, { version, text: `Out of order ${type}, not applied` });
    }
    if (!result.ok) {
      const state = await deps.workflow.state(submission.aRef);
      const text = `${type} cannot apply from ${state ?? 'an unknown state'}`;
      return addNote(submission, clock, { version, text, flagged: true });
    }
  }
  if (action.kind !== 'none') {
    next = addNote(next, clock, {
      version,
      text: action.note,
      detail,
      flagged: action.kind === 'flag',
    });
  }
  return { ...next, lastAppliedSeq: { ...next.lastAppliedSeq, [version]: seq } };
}

export async function applySafely(
  deps: SenderDeps,
  submission: SentSubmission,
  message: StatusMessage,
): Promise<SentSubmission> {
  try {
    return await applyMessage(deps, submission, message);
  } catch {
    const text = `Could not apply ${message.type}`;
    return addNote(submission, deps.context.clock, {
      version: message.version,
      text,
      flagged: true,
    });
  }
}
