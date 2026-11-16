import { CheckStatus } from './types.js';
import type { CheckResult } from './types.js';

type CheckResultOpts = Omit<CheckResult, 'status' | 'message'>;

export function pass(message: string, opts?: Omit<CheckResultOpts, 'cause'>): CheckResult {
  return { status: CheckStatus.pass, message, ...opts };
}

export function fail(message: string, opts?: CheckResultOpts): CheckResult {
  return { status: CheckStatus.fail, message, ...opts };
}

export function error(message: string, opts?: CheckResultOpts): CheckResult {
  return { status: CheckStatus.error, message, ...opts };
}
