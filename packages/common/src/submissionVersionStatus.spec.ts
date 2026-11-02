// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { isUnfinishedVersionStatus } from './submissionVersionStatus.js';

describe('isUnfinishedVersionStatus', () => {
  it.each(['DRAFT', 'INCOMPLETE'])('is true for %s', (status) => {
    expect(isUnfinishedVersionStatus(status)).toBe(true);
  });

  it.each(['PENDING', 'PUBLISHED', 'draft'])('is false for %s', (status) => {
    expect(isUnfinishedVersionStatus(status)).toBe(false);
  });
});
