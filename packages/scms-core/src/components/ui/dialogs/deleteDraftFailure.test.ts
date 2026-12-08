// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { deleteDraftFailure } from './deleteDraftFailure.js';

describe('deleteDraftFailure', () => {
  it("says the server's reason when it refuses with a message", () => {
    expect(
      deleteDraftFailure(
        { error: { type: 'general', message: 'Draft submission not found' } },
        'submission',
      ),
    ).toBe('Draft submission not found');
  });

  it("says the server's reason when it fails with a plain error", () => {
    expect(
      deleteDraftFailure({ success: false, error: 'Failed to delete draft work' }, 'work'),
    ).toBe('Failed to delete draft work');
  });

  it('counts the drafts that a delete-all left behind', () => {
    expect(deleteDraftFailure({ success: true, deleted: 1, failed: 2 }, 'submission')).toBe(
      "2 draft submissions couldn't be deleted",
    );
    expect(deleteDraftFailure({ success: true, deleted: 2, failed: 1 }, 'deposit')).toBe(
      "1 draft deposit couldn't be deleted",
    );
  });

  it('says nothing when every draft went', () => {
    expect(deleteDraftFailure({ success: true }, 'work')).toBeUndefined();
    expect(deleteDraftFailure({ success: true, deleted: 2, failed: 0 }, 'work')).toBeUndefined();
  });
});
