// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { deleteDraftConfirmation } from './deleteDraftConfirmation.js';

describe('deleteDraftConfirmation', () => {
  it('keeps the wording for draft works', () => {
    expect(deleteDraftConfirmation('work', 'My preprint')).toEqual({
      title: 'Delete Draft Work',
      description:
        'Are you sure you want to delete the draft work "My preprint"? This action cannot be undone.',
    });
  });

  it('names what the screen calls its drafts', () => {
    expect(deleteDraftConfirmation('entry', 'Sleep patterns in a model organism')).toEqual({
      title: 'Delete Draft Entry',
      description:
        'Are you sure you want to delete the draft entry "Sleep patterns in a model organism"? This action cannot be undone.',
    });
  });
});
