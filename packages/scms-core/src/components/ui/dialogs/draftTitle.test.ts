// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { draftTitle } from './draftTitle.js';

describe('draftTitle', () => {
  it('shows the title the draft has', () => {
    expect(
      draftTitle(
        { workTitle: 'Sleep patterns in a model organism', dateCreated: '2026-11-20T12:00:00' },
        'entry',
      ),
    ).toBe('Sleep patterns in a model organism');
  });

  it('tells untitled drafts apart by the day they started', () => {
    expect(draftTitle({ workTitle: '', dateCreated: '2026-11-20T12:00:00' }, 'entry')).toBe(
      'Untitled entry, started Nov 20, 2026',
    );
  });
});
