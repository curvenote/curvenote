// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  MAX_VALIDATION_ERROR_ISSUES,
  MAX_VALIDATION_ERROR_MESSAGE_LENGTH,
} from '@curvenote/scms-core/server';
import { validateFormData } from './app.schemas.js';

describe('validateFormData', () => {
  it('bounds both the message and raw issues for invalid arrays', () => {
    let thrown: any;
    try {
      validateFormData(
        z.array(z.string()),
        Array.from({ length: 50 }, () => 0),
      );
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeDefined();
    expect(thrown.issues).toHaveLength(MAX_VALIDATION_ERROR_ISSUES);
    expect(thrown.message).toContain('30 more validation issues omitted');
    expect(thrown.message.length).toBeLessThanOrEqual(MAX_VALIDATION_ERROR_MESSAGE_LENGTH);
  });
});
