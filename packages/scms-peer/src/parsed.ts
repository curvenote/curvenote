import { z, type ZodType } from 'zod';

export type Parsed<T> = { ok: true; value: T } | { ok: false; issues: string[] };

export function parseWith<T>(schema: ZodType<T>, value: unknown): Parsed<T> {
  const result = schema.safeParse(value);
  if (result.success) {
    return { ok: true, value: result.data };
  }
  return { ok: false, issues: result.error.issues.map((issue) => issue.message) };
}

export function text(field: string) {
  return z.string({ error: `${field} must be a string` }).min(1, `${field} must be a string`);
}

export function positiveInteger(field: string) {
  return z
    .number({ error: `${field} must be a positive integer` })
    .int(`${field} must be a positive integer`)
    .positive(`${field} must be a positive integer`);
}
