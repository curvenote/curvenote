/**
 * The sweep's second set of expectations. A row may name what it expects when every
 * scope helper answers from explicit grants (`api.authzEnforce` all `scopes`, which the test config
 * sets from SCMS_TEST_AUTHZ_ENFORCE=scopes): `enforced: { status, location? }`. The default run
 * (every helper `bypass`, as the schema defaults) reads only `status` and `location`, so a row's
 * `enforced` never changes what the default run expects.
 */
import type { TestCase } from './suites';

export type EnforceRun = 'bypass' | 'scopes' | 'mixed';

const HELPERS = ['work', 'site', 'general'] as const;

/** Which run a loaded config is: every helper bypass, every helper scopes, or a mix. */
export function enforceRun(config: { api?: { authzEnforce?: unknown } } | undefined): EnforceRun {
  const entry = (config?.api?.authzEnforce ?? {}) as Record<string, unknown>;
  const modes = HELPERS.map((helper) => (entry[helper] === 'scopes' ? 'scopes' : 'bypass'));
  if (modes.every((mode) => mode === 'bypass')) return 'bypass';
  if (modes.every((mode) => mode === 'scopes')) return 'scopes';
  return 'mixed';
}

/**
 * The status and location a row expects in this run. In a mixed run a row that names `enforced`
 * cannot say which helper decides it, so it throws.
 */
export function expectedOutcome(
  row: Pick<TestCase, 'title' | 'status' | 'location' | 'enforced'>,
  run: EnforceRun,
  fallbackStatus?: number,
): { status: number | undefined; location: string | undefined } {
  const status = row.status ?? fallbackStatus;
  if (!row.enforced || run === 'bypass') return { status, location: row.location };
  if (run === 'mixed') {
    throw new Error(
      `${row.title ?? 'a row'} names enforced expectations, which hold only when every api.authzEnforce helper is scopes`,
    );
  }
  return { status: row.enforced.status, location: row.enforced.location };
}
