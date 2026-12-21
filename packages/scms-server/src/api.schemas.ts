import type { ZodError, z } from 'zod';
import { httpError, serializeValidationIssues } from '@curvenote/scms-core/server';

export {
  MAX_VALIDATION_ERROR_ISSUES,
  MAX_VALIDATION_ERROR_MESSAGE_LENGTH,
} from '@curvenote/scms-core/server';

/**
 * Validates data against a Zod schema and returns the parsed result.
 * Throws a Bad Request error if validation fails.
 *
 * @template U The Zod schema type extending AnyZodObject
 * @param {U} schema - The Zod schema to validate against
 * @param {any} data - The data to validate
 * @returns {z.infer<typeof schema>} The validated and parsed data
 * @throws {Error} Throws an HTTP 400 error with detailed validation issues if validation fails
 */
export function validate<U extends z.ZodObject<any>>(schema: U, data: any): z.infer<typeof schema> {
  try {
    return schema.parse(data) as z.infer<typeof schema>;
  } catch (error: any) {
    throw httpError(400, serializeValidationIssues((error as ZodError).issues));
  }
}
