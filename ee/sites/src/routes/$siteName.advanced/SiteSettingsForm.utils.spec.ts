// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { makePrivateWarning } from './SiteSettingsForm.utils.js';

describe('makePrivateWarning', () => {
  it('warns how many DOIs stop resolving when a public Site with live DOIs goes private', () => {
    expect(makePrivateWarning({ wasPrivate: false, makePrivate: true, liveDoiCount: 3 })).toBe(
      'Making this Site private breaks its 3 registered DOIs: readers who follow them will see "not found". Continue?',
    );
  });

  it('uses the singular for one DOI', () => {
    expect(makePrivateWarning({ wasPrivate: false, makePrivate: true, liveDoiCount: 1 })).toBe(
      'Making this Site private breaks its registered DOI: readers who follow it will see "not found". Continue?',
    );
  });

  it('does not warn without live DOIs or when privacy does not change to private', () => {
    expect(
      makePrivateWarning({ wasPrivate: false, makePrivate: true, liveDoiCount: 0 }),
    ).toBeNull();
    expect(makePrivateWarning({ wasPrivate: true, makePrivate: true, liveDoiCount: 3 })).toBeNull();
    expect(
      makePrivateWarning({ wasPrivate: false, makePrivate: false, liveDoiCount: 3 }),
    ).toBeNull();
  });
});
