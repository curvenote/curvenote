/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { copyFor, linkProblem, primaryProblem, unlinkProblem } from './providers';

describe('linkProblem', () => {
  it('refuses email, which My Account adds with a code', () => {
    expect(linkProblem('email')).toBe('Email addresses are added in My Account.');
  });
  it('lets any other provider be linked', () => {
    expect(linkProblem('orcid')).toBeNull();
  });
});

describe('unlinkProblem', () => {
  it('keeps the only sign-in', () => {
    expect(unlinkProblem('google', 'google', 1)).toMatch(/only sign-in/);
    expect(unlinkProblem('orcid', 'google', 1)).toMatch(/only sign-in/);
  });

  it('keeps the primary sign-in', () => {
    expect(unlinkProblem('google', 'google', 2)).toMatch(/primary sign-in/);
  });

  it('leaves email addresses to My Account, which manages them', () => {
    expect(unlinkProblem('email', 'google', 3)).toMatch(/My Account/);
  });

  it('lets any other account go', () => {
    expect(unlinkProblem('orcid', 'google', 2)).toBeNull();
    expect(unlinkProblem('orcid', null, 2)).toBeNull();
  });
});

describe('primaryProblem', () => {
  const linked = [
    { provider: 'google', pending: false },
    { provider: 'orcid', pending: false },
    { provider: 'github', pending: true },
  ];

  it('lets another linked account become primary', () => {
    expect(primaryProblem('orcid', 'google', linked)).toBeNull();
    expect(primaryProblem('orcid', null, linked)).toBeNull();
  });

  it('says when it already is', () => {
    expect(primaryProblem('google', 'google', linked)).toMatch(/already/);
  });

  it('refuses an account that isn’t linked, or is still linking', () => {
    expect(primaryProblem('bluesky', 'google', linked)).toMatch(/not linked/i);
    expect(primaryProblem('github', 'google', linked)).toMatch(/not linked/i);
  });
});

describe('copyFor', () => {
  it('says something for a provider it doesn’t know', () => {
    expect(copyFor('test-provider').why).toBeTruthy();
  });
});
