/**
 * Which handler errors the in-process runner rethrows so the queue redelivers (transient), and
 * which fail the job. A credential refusal and missing machine token keys never
 * get better on a retry, so they are never transient, decided by their type (or name, for another
 * copy of the class), never by their message, which names job and work UUIDs.
 */
import { JobCredentialRefused } from '../profiles/issue.server.js';
import { MachineTokensNotConfigured } from '../../machine-tokens/types.js';

const NEVER_TRANSIENT_NAMES = new Set(['JobCredentialRefused', 'MachineTokensNotConfigured']);

/** A `JobCredentialRefused` or `MachineTokensNotConfigured`: retrying cannot help. */
export function isNeverTransientJobError(err: unknown): boolean {
  if (err instanceof JobCredentialRefused || err instanceof MachineTokensNotConfigured) return true;
  return err instanceof Error && NEVER_TRANSIENT_NAMES.has(err.name);
}

/**
 * A 503 or 429 written as a number of its own ("upstream 503", "HTTP 429"). A UUID that happens to
 * hold those digits (`0190c3a4-5036-…`, about 3% of job and version ids) is not one: matching digits
 * anywhere in the message made a handler error that names such an id look transient, so it was
 * retried instead of failing.
 */
const TRANSIENT_STATUS = /\b(?:503|429)\b/;

/**
 * Not a never-transient error, and its message names a refused or timed-out connection, or a 503
 * or 429 status.
 */
export function isTransientJobError(err: unknown): boolean {
  if (isNeverTransientJobError(err)) return false;
  const errMessage = err instanceof Error ? err.message : String(err);
  return (
    errMessage.includes('ECONNREFUSED') ||
    errMessage.includes('ETIMEDOUT') ||
    TRANSIENT_STATUS.test(errMessage)
  );
}
