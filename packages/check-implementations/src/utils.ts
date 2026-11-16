import { CheckStatus } from '@curvenote/check-definitions';
import type { CheckDefinition, CheckResult } from '@curvenote/check-definitions';
import type { ISession } from 'myst-cli';
import type { RuleId } from 'myst-common';
import type { CheckInterface } from './types.js';

/**
 * Add validation function to a CheckDefinition for MyST errors
 *
 * The validation function returns a failing CheckResult if a warning
 * with matching check.id exists in the redux store. If no matching warning
 * exists, the function returns nothing.
 */
export function checkStoreHasWarning(check: CheckDefinition): CheckInterface {
  const validate = async (session: ISession) => {
    const warnings = session.getAllWarnings(check.id as RuleId);
    return warnings.map((warning) => {
      const result: CheckResult = {
        status: CheckStatus.fail,
        message: warning.message,
        file: warning.file,
      };
      if (warning.position) {
        result.position = warning.position;
      }
      return result;
    });
  };
  return { ...check, validate };
}

export { pass, fail, error } from '@curvenote/check-definitions';

export function withFile(
  results: CheckResult | CheckResult[],
  file: string,
): CheckResult | CheckResult[] {
  if (Array.isArray(results)) {
    return results.map((result) => ({ ...result, file }));
  }
  return { ...results, file };
}
