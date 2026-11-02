// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { EligibleKindDTO } from '../../backend/doi/types.js';
import { doiSetupNotice, isDoiSetUp } from './setupNotice.js';

const post: EligibleKindDTO = {
  id: 'kind-post',
  title: 'Post',
  doiContentType: 'PREPRINT',
  publishedCount: 5,
};
const research: EligibleKindDTO = {
  id: 'kind-research',
  title: 'Research Article',
  doiContentType: null,
  publishedCount: 0,
};
const backUrl = '/app/sites/opennotes/submissions/s1';

describe('isDoiSetUp', () => {
  it('is true once the method is active and a kind gets DOIs', () => {
    expect(isDoiSetUp('ACTIVE', [research, post])).toBe(true);
  });

  it('is false while no kind gets DOIs', () => {
    expect(isDoiSetUp('ACTIVE', [research])).toBe(false);
  });

  it('is false while the site waits for its Crossref role', () => {
    expect(isDoiSetUp('PENDING_ROLE', [post])).toBe(false);
  });
});

describe('doiSetupNotice', () => {
  const base = { kinds: [research], backUrl, justSetUp: false };

  it('promises the way back while setup has not started', () => {
    expect(doiSetupNotice({ ...base, status: null })).toEqual({ kind: 'return_after_setup' });
  });

  it('says nothing before setup when not opened from an article', () => {
    expect(doiSetupNotice({ ...base, status: null, backUrl: null })).toBeNull();
  });

  it('asks for kinds once the method is active and no kind gets DOIs', () => {
    expect(doiSetupNotice({ ...base, status: 'ACTIVE' })).toEqual({ kind: 'choose_kinds' });
    expect(doiSetupNotice({ ...base, status: 'ACTIVE', backUrl: null })).toEqual({
      kind: 'choose_kinds',
    });
  });

  it('says the site is set up, with the way back, when opened from an article', () => {
    expect(doiSetupNotice({ ...base, status: 'ACTIVE', kinds: [post] })).toEqual({
      kind: 'set_up',
      backUrl,
    });
  });

  it('says the site is set up right after the save that finished it', () => {
    expect(
      doiSetupNotice({ status: 'ACTIVE', kinds: [post], backUrl: null, justSetUp: true }),
    ).toEqual({ kind: 'set_up', backUrl: null });
  });

  it('says nothing on a later visit to a set-up site from the sidebar', () => {
    expect(
      doiSetupNotice({ status: 'ACTIVE', kinds: [post], backUrl: null, justSetUp: false }),
    ).toBeNull();
  });

  it('goes back to asking for kinds when every kind is turned off', () => {
    expect(
      doiSetupNotice({ status: 'ACTIVE', kinds: [research], backUrl: null, justSetUp: true }),
    ).toEqual({ kind: 'choose_kinds' });
  });

  it('never says set up while waiting for the Crossref role, and keeps the way back', () => {
    expect(doiSetupNotice({ ...base, status: 'PENDING_ROLE', kinds: [post] })).toEqual({
      kind: 'awaiting_role',
      backUrl,
    });
    expect(
      doiSetupNotice({ ...base, status: 'PENDING_ROLE', kinds: [post], backUrl: null }),
    ).toBeNull();
  });
});
