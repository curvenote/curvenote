import { retryDelay } from '@curvenote/scms-peer';
import type { SubmitOutcome } from '@curvenote/submission-sender';

export type SendStep =
  { kind: 'sent' } | { kind: 'retry'; delayMs: number } | { kind: 'give-up'; note: string };

type Attempt = { attempt: number; origin: string };

const FINAL_REASONS: ReadonlySet<string> = new Set(['revision-not-allowed']);

function refusalNote(origin: string, status: number | null, reason: string | null): string {
  if (status === null) {
    return `No answer from ${origin}`;
  }
  if (reason) {
    return `${origin} answered ${status}: ${reason}`;
  }
  return `${origin} answered ${status}`;
}

export function nextSendStep(outcome: SubmitOutcome, { attempt, origin }: Attempt): SendStep {
  if (outcome.ok) {
    return { kind: 'sent' };
  }
  const note = refusalNote(origin, outcome.status, outcome.reason);
  if (outcome.status === 409 && outcome.reason && FINAL_REASONS.has(outcome.reason)) {
    return { kind: 'give-up', note };
  }
  const delayMs = retryDelay(attempt);
  if (delayMs === null) {
    return { kind: 'give-up', note };
  }
  return { kind: 'retry', delayMs };
}
