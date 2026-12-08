import type { Clock } from '@curvenote/scms-peer';
import type { SentSubmission } from './store.js';

export type NoteInput = {
  version: number;
  text: string;
  detail?: string | null;
  flagged?: boolean;
};

export function addNote(
  submission: SentSubmission,
  clock: Clock,
  { version, text, detail = null, flagged = false }: NoteInput,
): SentSubmission {
  const at = new Date(clock.now()).toISOString();
  return { ...submission, notes: [...submission.notes, { version, at, text, detail, flagged }] };
}
