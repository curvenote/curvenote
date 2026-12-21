import type { ZodError } from 'zod';
import { serializeValidationIssues } from './validationErrors.js';

export function formatZodError(error?: ZodError) {
  return error
    ? serializeValidationIssues(
        error.issues,
        (e) => `[${e.code}] ${e.path.join('/')} ${e.message.toLocaleLowerCase()}`,
      )
    : 'Unknown Zod Error';
}
