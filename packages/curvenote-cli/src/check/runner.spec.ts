import { describe, expect, it, vi } from 'vitest';
import type { CheckInterface } from '@curvenote/check-implementations';
import type { Check, CheckResult } from '@curvenote/check-definitions';
import { CheckStatus } from '@curvenote/check-definitions';
import type { ISession } from '../session/types.js';
import { runChecks, sortCheckResults } from './runner.js';

const session = {
  log: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
} as unknown as ISession;

function fakeCheck(id: string, result: CheckResult | CheckResult[]): CheckInterface {
  return {
    id,
    title: `Check ${id}`,
    purpose: `test ${id}`,
    tags: ['test'],
    validate: () => result,
  };
}

async function run(checks: Check[], implementations: CheckInterface[]) {
  const results = await runChecks(session, checks, implementations);
  return { results, report: sortCheckResults(results) };
}

describe('runChecks optional merging', () => {
  it('keeps a failing result optional when the kind marks the check optional', async () => {
    const { results, report } = await run(
      [{ id: 'a', optional: true }],
      [fakeCheck('a', { status: CheckStatus.fail, message: 'broken' })],
    );
    expect(results).toHaveLength(1);
    expect(results[0].optional).toBe(true);
    expect(report.status).toBe(CheckStatus.pass);
  });

  it('lets a failing result make a required check optional', async () => {
    const { results, report } = await run(
      [{ id: 'a' }],
      [fakeCheck('a', { status: CheckStatus.fail, message: 'ignored', optional: true })],
    );
    expect(results[0].optional).toBe(true);
    expect(report.status).toBe(CheckStatus.pass);
  });

  it('fails the run on a failing result for a required check', async () => {
    const { results, report } = await run(
      [{ id: 'a' }],
      [fakeCheck('a', { status: CheckStatus.fail, message: 'broken' })],
    );
    expect(results[0].optional).toBe(false);
    expect(report.status).toBe(CheckStatus.fail);
  });

  it('keeps a kind-optional check optional when the result sends optional: false', async () => {
    const { results, report } = await run(
      [{ id: 'a', optional: true }],
      [fakeCheck('a', { status: CheckStatus.fail, message: 'broken', optional: false })],
    );
    expect(results[0].optional).toBe(true);
    expect(report.status).toBe(CheckStatus.pass);
  });

  it('only runs the checks the kind lists', async () => {
    const other = fakeCheck('b', { status: CheckStatus.fail, message: 'should not run' });
    const validateOther = vi.spyOn(other, 'validate');
    const { results, report } = await run(
      [{ id: 'a' }],
      [fakeCheck('a', { status: CheckStatus.pass, message: 'ok' }), other],
    );
    expect(results.map(({ id }) => id)).toEqual(['a']);
    expect(validateOther).not.toHaveBeenCalled();
    expect(report.status).toBe(CheckStatus.pass);
  });
});
