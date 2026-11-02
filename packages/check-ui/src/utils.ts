import { CheckStatus } from '@curvenote/check-definitions';
import type { CheckDefinition, CheckResult } from '@curvenote/check-definitions';
import type { Processed, ProcessedHelp, Results } from './types.js';

export function processChecks(checks: (CheckResult & CheckDefinition)[]): Results {
  const dict: Record<string, Omit<Processed, 'errors' | 'status' | 'nice'>> = {};
  checks.forEach((check) => {
    dict[check.id] ??= {
      id: check.id,
      title: check.title,
      purpose: check.purpose,
      tags: check.tags,
      optional: check.optional,
      help: check.help,
      checks: [],
    };
    dict[check.id].checks.push(check);
  });
  const processed = Object.values(dict) as Processed[];
  processed.forEach((p) => {
    p.status = p.checks.reduce((result, next) => result && next.status === 'pass', true)
      ? CheckStatus.pass
      : p.checks.reduce((result, next) => result && next.status === CheckStatus.error, true)
        ? CheckStatus.error
        : CheckStatus.fail;
    p.errors = processChecks(
      checks
        .filter(({ status, cause }) => status === CheckStatus.error && cause === p.id)
        .map((c) => {
          (c as any).hide = true;
          if (p.optional) (c as any).optionalCause = true;
          return c;
        }),
    ).results;
    if (p.status != CheckStatus.pass) {
      p.processedHelp = [
        ...p.checks.map(({ help, optional, status }) =>
          help ? { help, optional, status } : undefined,
        ),
        ...p.errors.map(({ help, optional, status }) =>
          help ? { help: `${help}${optional ? ' (optional)' : ''}`, optional, status } : undefined,
        ),
      ]
        .filter((h): h is ProcessedHelp => !!h)
        .reduce((arr, item) => {
          if (arr.find((val) => val.help === item.help && val.status === item.status)) {
            return arr;
          } else {
            return [...arr, item];
          }
        }, [] as ProcessedHelp[]);
    }
    if (p.status === CheckStatus.pass) {
      p.nice = [...new Set(p.checks.map(({ nice }) => nice).filter((n): n is string => !!n))];
    }
  });
  processed.forEach((p) => {
    p.hide = p.checks.reduce((result, next) => result && (next as any).hide, true);
  });
  const order = { pass: 0, fail: 1, error: 1 };
  const results = processed.sort(({ status: s1 }, { status: s2 }) => order[s1] - order[s2]);
  const passed = checks.filter(({ status }) => status === CheckStatus.pass);
  const failed = checks.filter(({ status }) => status !== CheckStatus.pass);
  return {
    results,
    checksRan: checks.length,
    checksPassed: passed.length,
    checksFailed: failed.length,
    optionalChecksFailed: failed.filter(
      ({ optional, optionalCause }: any) => !!optional || !!optionalCause,
    ).length,
  };
}
