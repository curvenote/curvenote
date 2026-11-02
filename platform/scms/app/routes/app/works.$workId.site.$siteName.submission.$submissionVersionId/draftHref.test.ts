/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { draftHref } from './draftHref';

const draft = { workId: 'w_4f2a', siteName: 'neuro-letters', submissionVersionId: 'sv_81c2' };

describe('draftHref', () => {
  it('addresses the draft on its site', () => {
    expect(draftHref(draft)).toBe('/app/works/w_4f2a/site/neuro-letters/submission/sv_81c2');
  });

  it('addresses one of its steps', () => {
    expect(draftHref(draft, 1)).toBe(
      '/app/works/w_4f2a/site/neuro-letters/submission/sv_81c2?step=2',
    );
  });
});
