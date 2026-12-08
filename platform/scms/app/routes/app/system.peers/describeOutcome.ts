import type { GeneralError } from '@curvenote/scms-core';
import type { PingOutcome } from '@curvenote/scms-peer';

export type ActionError = { error: GeneralError };

export type ActionResult = { success?: boolean; message?: string } | ActionError;

export type TestResult = { outcome: PingOutcome };

export function isActionError(data: unknown): data is ActionError {
  return typeof data === 'object' && data !== null && 'error' in data;
}

export function describeOutcome(outcome: PingOutcome, host: string): string {
  if (outcome.ok) {
    return 'Connected';
  }
  switch (outcome.reason) {
    case 'not-trusted':
      return `${host} doesn't trust this SCMS yet (not added, or the keys don't match)`;
    case 'unknown-peer':
      return `${host} doesn't know this SCMS yet`;
    case 'peer-not-active':
      return `${host} hasn't activated this SCMS`;
    case 'unreachable':
      return `Could not reach ${host}`;
    case 'no-signing-key':
      return 'This SCMS has no signing key';
    case 'not-configured':
      return `${host} has no signing key yet`;
    case 'unexpected-response':
      return `${host} answered HTTP ${outcome.status}`;
    default:
      return `${host} refused the connection (${outcome.reason})`;
  }
}
