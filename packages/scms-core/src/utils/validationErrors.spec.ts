// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { formatZodError } from './formatZodError.js';
import {
  MAX_VALIDATION_ERROR_ISSUES,
  MAX_VALIDATION_ERROR_MESSAGE_LENGTH,
  boundedValidationIssues,
  serializeValidationIssues,
} from './validationErrors.js';

function invalidArrayError(length: number) {
  const result = z.array(z.string()).safeParse(Array.from({ length }, () => 0));
  if (result.success) throw new Error('expected validation to fail');
  return result.error;
}

describe('validationErrors', () => {
  it('bounds raw issues and summarizes omissions', () => {
    const error = invalidArrayError(50);
    const bounded = boundedValidationIssues(error.issues);

    expect(bounded).toHaveLength(MAX_VALIDATION_ERROR_ISSUES);
    const serialized = serializeValidationIssues(error.issues);
    expect(serialized).toContain('30 more validation issues omitted');
    expect(serialized.length).toBeLessThanOrEqual(MAX_VALIDATION_ERROR_MESSAGE_LENGTH);
  });

  it('truncates oversized issue messages before serializing them', () => {
    const result = z
      .array(z.string().refine(() => false, { message: 'x'.repeat(10_000) }))
      .safeParse(['bad']);
    if (result.success) throw new Error('expected validation to fail');

    expect(boundedValidationIssues(result.error.issues)[0].message.length).toBeLessThanOrEqual(512);
    expect(serializeValidationIssues(result.error.issues).length).toBeLessThanOrEqual(
      MAX_VALIDATION_ERROR_MESSAGE_LENGTH,
    );
  });

  it('bounds unrecognized key lists instead of copying every rejected key', () => {
    const input: Record<string, boolean> = {};
    for (let index = 0; index < 10_000; index += 1) input[`${'x'.repeat(100)}${index}`] = true;
    const result = z.object({ enable: z.boolean().optional() }).strict().safeParse(input);
    if (result.success) throw new Error('expected validation to fail');

    const [bounded] = boundedValidationIssues(result.error.issues) as any[];
    expect(result.error.issues[0]).toMatchObject({ code: 'unrecognized_keys' });
    expect(bounded.keys).toHaveLength(20);
    expect(JSON.stringify(bounded).length).toBeLessThan(10_000);
  });

  it('bounds formatZodError output', () => {
    const formatted = formatZodError(invalidArrayError(50));

    expect(formatted).toContain('30 more validation issues omitted');
    expect(formatted.length).toBeLessThanOrEqual(MAX_VALIDATION_ERROR_MESSAGE_LENGTH);
  });
});
