/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { workVersionLabel } from './workVersionLabel';

const date = '2026-11-04T10:00:00.000Z';

describe('workVersionLabel', () => {
  it('names a submitted work version by its number and date', () => {
    expect(workVersionLabel({ versionNumber: 2, date })).toBe('v2 · Nov 04, 2026');
  });

  it('calls a work version Draft until it is confirmed', () => {
    expect(workVersionLabel({ draft: true, date })).toBe('Draft · Nov 04, 2026');
  });
});
