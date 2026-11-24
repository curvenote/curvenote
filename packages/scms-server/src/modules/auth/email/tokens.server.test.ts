// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { createLinkToken, open, readLinkToken, seal, SIGN_IN_MAX_AGE_MS } from './tokens.server.js';

const SECRET = 'a-cookie-secret-for-tests';
const claims = { email: 'ada@example.com', nonce: 'n0nce', issuedAt: 1_000_000 };

describe('seal and open', () => {
  it('round-trips a payload, and hides it', () => {
    const token = seal({ e: 'ada@example.com' }, SECRET);
    expect(token).not.toContain('ada');
    expect(open(token, SECRET)).toEqual({ e: 'ada@example.com' });
  });

  it('refuses another key, and any change to the token', () => {
    const token = seal({ e: 'ada@example.com' }, SECRET);
    expect(open(token, 'another-secret')).toBeNull();
    const flipped = token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA');
    expect(open(flipped, SECRET)).toBeNull();
    expect(open('not-a-token', SECRET)).toBeNull();
  });
});

describe('link tokens', () => {
  it('reads back what was sealed, within 15 minutes', () => {
    const token = createLinkToken({ ...claims, returnTo: '/app/works' }, SECRET);
    const now = claims.issuedAt + SIGN_IN_MAX_AGE_MS - 1;
    expect(readLinkToken(token, SECRET, now)).toEqual({
      ok: true,
      claims: { ...claims, returnTo: '/app/works' },
    });
  });

  it('expires after 15 minutes', () => {
    const token = createLinkToken(claims, SECRET);
    const now = claims.issuedAt + SIGN_IN_MAX_AGE_MS + 1;
    expect(readLinkToken(token, SECRET, now)).toEqual({ ok: false, reason: 'expired' });
  });

  it("refuses a sealed payload that isn't a sign-in link", () => {
    const token = seal(
      { p: 'something-else', e: 'ada@example.com', n: 'x', t: claims.issuedAt },
      SECRET,
    );
    expect(readLinkToken(token, SECRET, claims.issuedAt)).toEqual({ ok: false, reason: 'invalid' });
  });
});
