// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { ClientSideSafeAuthOptions, ClientSigninSignupConfig } from '@curvenote/scms-core';
import { getSignInState } from './signInState';

function providers(...list: Record<string, unknown>[]) {
  return list as unknown as ClientSideSafeAuthOptions[];
}

const ALL: ClientSigninSignupConfig = { signin: { mode: 'all' }, signup: {} };

describe('getSignInState', () => {
  it('keeps the providers that allow sign-in, in config order', () => {
    const state = getSignInState(
      ALL,
      providers(
        { provider: 'okta', allowLogin: true },
        { provider: 'github', allowLogin: false },
        { provider: 'orcid', allowLogin: true },
      ),
    );
    expect(state.providers.map((p) => p.provider)).toEqual(['okta', 'orcid']);
  });

  it('is not enabled without a signup config, or with signup off', () => {
    const list = providers({ provider: 'github', allowLogin: true });
    expect(getSignInState(undefined, list).enabled).toBe(false);
    expect(getSignInState({ signin: { mode: 'all' } }, list).enabled).toBe(false);
    expect(getSignInState(ALL, list).enabled).toBe(true);
  });

  describe('mode and preferred', () => {
    const list = providers(
      { provider: 'github', allowLogin: true },
      { provider: 'orcid', allowLogin: true },
      { provider: 'okta', allowLogin: false },
    );

    it('is all unless the config says preferred, and ignores a preferred provider then', () => {
      expect(getSignInState({ signin: {}, signup: {} }, list).mode).toBe('all');
      const state = getSignInState(
        { signin: { mode: 'all', preferred: 'orcid' }, signup: {} },
        list,
      );
      expect(state.mode).toBe('all');
      expect(state.preferred).toBeUndefined();
    });

    it('names the preferred provider when it allows sign-in', () => {
      const state = getSignInState(
        { signin: { mode: 'preferred', preferred: 'orcid' }, signup: {} },
        list,
      );
      expect(state.mode).toBe('preferred');
      expect(state.preferred).toBe('orcid');
    });

    it.each(['okta', 'google', undefined])(
      'leaves preferred unset when it is %s, which is not among the providers',
      (preferred) => {
        const state = getSignInState(
          { signin: { mode: 'preferred', preferred }, signup: {} },
          list,
        );
        expect(state.mode).toBe('preferred');
        expect(state.preferred).toBeUndefined();
      },
    );
  });

  describe('email code and password', () => {
    it('has the email code only when an email provider allows sign-in', () => {
      expect(
        getSignInState(ALL, providers({ provider: 'email', allowLogin: true })).hasEmailCode,
      ).toBe(true);
      expect(
        getSignInState(ALL, providers({ provider: 'email', allowLogin: false })).hasEmailCode,
      ).toBe(false);
      expect(
        getSignInState(ALL, providers({ provider: 'github', allowLogin: true })).hasEmailCode,
      ).toBe(false);
    });

    it('has the password form when Firebase allows sign-in and does not turn it off', () => {
      const has = (option: Record<string, unknown>) =>
        getSignInState(ALL, providers({ provider: 'firebase', ...option })).hasPassword;
      expect(has({ allowLogin: true })).toBe(true);
      expect(has({ allowLogin: true, passwordLogin: true })).toBe(true);
      expect(has({ allowLogin: true, passwordLogin: false })).toBe(false);
      expect(has({ allowLogin: false })).toBe(false);
    });

    it('has no password form without a Firebase provider', () => {
      expect(
        getSignInState(ALL, providers({ provider: 'email', allowLogin: true })).hasPassword,
      ).toBe(false);
    });
  });
});
