// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { fileLabelError } from './utils.js';

describe('fileLabelError', () => {
  it('refuses an empty label', () => {
    expect(fileLabelError('  ', [])).toBe('Label cannot be empty.');
  });

  it('refuses characters outside the allowed set', () => {
    expect(fileLabelError('Figure 1/2', [])).toBe(
      'Invalid characters: only letters, numbers, spaces, . , & ( ) - _ allowed.',
    );
  });

  it('refuses a label another file in the slot already has', () => {
    expect(fileLabelError('Figure 1', ['Figure 1', 'Figure 2'])).toBe(
      'Each label must be unique within this slot.',
    );
  });

  it('accepts a label that is new in the slot', () => {
    expect(fileLabelError('Figure 3', ['Figure 1', 'Figure 2'])).toBeNull();
  });
});
