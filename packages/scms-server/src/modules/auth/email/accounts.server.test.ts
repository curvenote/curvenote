// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { AddressLookup, CandidateUser, EmailAuthOptions } from './accounts.server.js';
import { decideSignIn, emailLinkRefusal, mayReceiveCode } from './accounts.server.js';

const EMAIL = 'ada@example.com';

function user(id: string, extra: Partial<CandidateUser> = {}, providers: string[] = []) {
  return {
    id,
    disabled: false,
    system_role: 'USER',
    linkedAccounts: providers.map((provider) => ({ provider, idAtProvider: 'x', pending: false })),
    ...extra,
  } satisfies CandidateUser;
}

const none: AddressLookup = { emailAccounts: [], verifiedAccounts: [], typedAtSignup: false };

const cases: [string, AddressLookup, EmailAuthOptions, ReturnType<typeof decideSignIn>][] = [
  // 1. An email linked account signs straight in.
  [
    'an email linked account',
    { ...none, emailAccounts: [user('u1', {}, ['email'])] },
    {},
    { kind: 'sign-in', user: user('u1', {}, ['email']), link: false },
  ],
  [
    'two email linked accounts',
    { ...none, emailAccounts: [user('u1'), user('u2')] },
    {},
    { kind: 'refuse', reason: 'duplicate' },
  ],
  // Signing up by email never makes a second account for an address someone holds.
  [
    'an email linked account, when new accounts are allowed',
    { ...none, emailAccounts: [user('u1', {}, ['email'])] },
    { provisionNewUser: true },
    { kind: 'sign-in', user: user('u1', {}, ['email']), link: false },
  ],
  [
    'a verified Google address, when new accounts are allowed',
    { ...none, verifiedAccounts: [user('u1', {}, ['google'])] },
    { provisionNewUser: true },
    { kind: 'sign-in', user: user('u1', {}, ['google']), link: true },
  ],
  // 2. A Google- or Okta-verified address signs in, and turns email sign-in on.
  [
    'a verified Google address',
    { ...none, verifiedAccounts: [user('u1', {}, ['google'])] },
    {},
    { kind: 'sign-in', user: user('u1', {}, ['google']), link: true },
  ],
  [
    'a verified address on two accounts',
    { ...none, verifiedAccounts: [user('u1'), user('u2')] },
    {},
    { kind: 'refuse', reason: 'duplicate' },
  ],
  [
    'a verified address, when the account has other addresses (it becomes one more)',
    { ...none, verifiedAccounts: [user('u1', {}, ['google', 'email'])] },
    {},
    { kind: 'sign-in', user: user('u1', {}, ['google', 'email']), link: true },
  ],
  [
    'an email linked account wins over a verified address elsewhere',
    { ...none, emailAccounts: [user('u1')], verifiedAccounts: [user('u2')] },
    {},
    { kind: 'sign-in', user: user('u1'), link: false },
  ],
  // 3. An address typed at signup never signs in on its own.
  [
    'only typed at signup',
    { ...none, typedAtSignup: true },
    { provisionNewUser: true },
    { kind: 'refuse', reason: 'not-enabled' },
  ],
  // 4. Nobody holds it.
  ['nobody, with provisioning', none, { provisionNewUser: true }, { kind: 'provision' }],
  ['nobody, without provisioning', none, {}, { kind: 'refuse', reason: 'no-account' }],
  // Accounts that never sign in by email.
  [
    'a disabled user',
    { ...none, emailAccounts: [user('u1', { disabled: true })] },
    {},
    { kind: 'refuse', reason: 'disabled' },
  ],
  [
    'a service account',
    { ...none, emailAccounts: [user('u1', { system_role: 'SERVICE' })] },
    {},
    { kind: 'refuse', reason: 'service' },
  ],
  [
    'a system service account',
    { ...none, verifiedAccounts: [user('u1', { system_role: 'SYSTEM_SERVICE' })] },
    {},
    { kind: 'refuse', reason: 'service' },
  ],
  [
    'a system admin, without adminLogin',
    { ...none, emailAccounts: [user('u1', { system_role: 'ADMIN' })] },
    {},
    { kind: 'refuse', reason: 'admin' },
  ],
  [
    'a system admin, with adminLogin',
    { ...none, emailAccounts: [user('u1', { system_role: 'ADMIN' })] },
    { adminLogin: true },
    { kind: 'sign-in', user: user('u1', { system_role: 'ADMIN' }), link: false },
  ],
  [
    'a user, when only admins may sign in by email',
    { ...none, emailAccounts: [user('u1')] },
    { allowLogin: false, adminLogin: true },
    { kind: 'refuse', reason: 'no-account' },
  ],
  [
    'a system admin, when only admins may sign in by email',
    { ...none, emailAccounts: [user('u1', { system_role: 'ADMIN' })] },
    { allowLogin: false, adminLogin: true },
    { kind: 'sign-in', user: user('u1', { system_role: 'ADMIN' }), link: false },
  ],
  [
    'nobody, with provisioning, when only admins may sign in by email',
    none,
    { allowLogin: false, adminLogin: true, provisionNewUser: true },
    { kind: 'refuse', reason: 'no-account' },
  ],
  [
    'an Okta-linked account, when Okta is SSO-only',
    { ...none, verifiedAccounts: [user('u1', {}, ['okta'])] },
    { ssoOnly: ['okta'] },
    { kind: 'refuse', reason: 'sso', provider: 'okta' },
  ],
  [
    'an Okta-linked account, when nothing is SSO-only',
    { ...none, verifiedAccounts: [user('u1', {}, ['okta'])] },
    {},
    { kind: 'sign-in', user: user('u1', {}, ['okta']), link: true },
  ],
  [
    'a blocked domain, even with an email linked account',
    { ...none, emailAccounts: [user('u1')] },
    { blockedDomains: ['Example.com'] },
    { kind: 'refuse', reason: 'blocked' },
  ],
];

describe('decideSignIn', () => {
  it.each(cases)('%s', (_name, lookup, options, expected) => {
    expect(decideSignIn(EMAIL, lookup, options)).toEqual(expected);
  });
});

describe('mayReceiveCode', () => {
  it('sends to any address some account holds', () => {
    expect(mayReceiveCode(EMAIL, { ...none, emailAccounts: [user('u1')] }, {})).toBe(true);
    expect(mayReceiveCode(EMAIL, { ...none, verifiedAccounts: [user('u1')] }, {})).toBe(true);
    expect(mayReceiveCode(EMAIL, { ...none, typedAtSignup: true }, {})).toBe(true);
  });

  it('sends to an unknown address only when new accounts are allowed', () => {
    expect(mayReceiveCode(EMAIL, none, {})).toBe(false);
    expect(mayReceiveCode(EMAIL, none, { provisionNewUser: true })).toBe(true);
  });

  describe('when only admins may sign in', () => {
    const adminOnly = { allowLogin: false, adminLogin: true, provisionNewUser: true };
    const admin = user('a1', { system_role: 'ADMIN' }, ['email']);

    it('sends to an admin the code signs in', () => {
      expect(mayReceiveCode(EMAIL, { ...none, emailAccounts: [admin] }, adminOnly)).toBe(true);
    });

    it('sends nothing to anyone else', () => {
      const lookups: AddressLookup[] = [
        { ...none, emailAccounts: [user('u1', {}, ['email'])] },
        { ...none, verifiedAccounts: [user('u1', {}, ['google'])] },
        { ...none, typedAtSignup: true },
        none,
      ];
      for (const lookup of lookups) expect(mayReceiveCode(EMAIL, lookup, adminOnly)).toBe(false);
      expect(
        mayReceiveCode(EMAIL, { ...none, emailAccounts: [admin] }, { allowLogin: false }),
      ).toBe(false);
    });
  });
});

describe('emailLinkRefusal', () => {
  const okta = [{ provider: 'okta', pending: false }];
  it('refuses an address at a blocked domain', () => {
    expect(emailLinkRefusal('Ada@Example.com', [], { blockedDomains: ['example.com'] })).toEqual({
      reason: 'blocked',
    });
  });
  it('refuses an account a single-sign-on provider covers', () => {
    expect(emailLinkRefusal(EMAIL, okta, { ssoOnly: ['okta'] })).toEqual({
      reason: 'sso',
      provider: 'okta',
    });
  });
  it('lets anything else through', () => {
    expect(emailLinkRefusal(EMAIL, okta, {})).toBeNull();
    expect(
      emailLinkRefusal(EMAIL, [{ provider: 'okta', pending: true }], { ssoOnly: ['okta'] }),
    ).toBeNull();
  });
});
