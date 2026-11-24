// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { hasVerifiedEmail } from './verification.server.js';

const verified = {
  email: 'ada@example.com',
  linkedAccounts: [{ provider: 'email', pending: false, idAtProvider: 'ada@example.com' }],
};

describe('hasVerifiedEmail', () => {
  it('counts only an email linked account that is not pending', () => {
    expect(hasVerifiedEmail(verified)).toBe(true);
    expect(hasVerifiedEmail({ linkedAccounts: [{ provider: 'email', pending: true }] })).toBe(
      false,
    );
    expect(hasVerifiedEmail({ linkedAccounts: [{ provider: 'google', pending: false }] })).toBe(
      false,
    );
  });
});
