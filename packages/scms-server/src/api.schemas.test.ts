/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  MAX_VALIDATION_ERROR_ISSUES,
  MAX_VALIDATION_ERROR_MESSAGE_LENGTH,
  validate,
} from './api.schemas.js';

describe('validate', () => {
  it('returns parsed data for a valid body', () => {
    const schema = z.object({ name: z.string() });
    expect(validate(schema, { name: 'ok' })).toEqual({ name: 'ok' });
  });

  it('caps the number of serialized issues and says how many were omitted', async () => {
    const schema = z.object({ files: z.array(z.string()) });
    const files = Array.from({ length: MAX_VALIDATION_ERROR_ISSUES + 30 }, () => 0);
    const thrown = await Promise.resolve()
      .then(() => validate(schema, { files }))
      .catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(Response);
    const response = thrown as Response;
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.message).toContain('and 30 more validation issues omitted');
    expect(body.message.length).toBeLessThanOrEqual(MAX_VALIDATION_ERROR_MESSAGE_LENGTH);
    expect((body.message.match(/invalid_type/g) ?? []).length).toBe(MAX_VALIDATION_ERROR_ISSUES);
  });

  it('caps the total serialized error length even when few issues carry long messages', async () => {
    const schema = z.object({
      value: z.string().refine(() => false, { error: 'x'.repeat(10_000) }),
    });
    const thrown = await Promise.resolve()
      .then(() => validate(schema, { value: 'input' }))
      .catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(Response);
    const body = await (thrown as Response).json();
    expect(body.message).toContain('...');
    expect((body.message.match(/x/g) ?? []).length).toBeLessThanOrEqual(512);
    expect(body.message.length).toBeLessThanOrEqual(MAX_VALIDATION_ERROR_MESSAGE_LENGTH);
  });
});
