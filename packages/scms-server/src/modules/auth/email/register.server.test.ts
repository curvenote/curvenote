// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Authenticator } from 'remix-auth';

/**
 * The email strategy when another account confirms the address between the decision and the
 * write: the unique index on confirmed addresses refuses the write (P2002), and the person is
 * told the address signs in elsewhere, rather than shown an error. The database and the services
 * are mocked; `email-sign-up.spec.ts` (integration) covers the rest against a real database.
 */

const decision = vi.hoisted(() => ({ current: { kind: 'provision' } as any }));
const db = vi.hoisted(() => ({
  create: vi.fn(),
  upsert: vi.fn(),
  getUser: vi.fn(),
}));

vi.mock('./accounts.server.js', () => ({
  lookupAddress: async () => ({ emailAccounts: [], verifiedAccounts: [], typedAtSignup: false }),
  decideSignIn: () => decision.current,
  refusalMessage: (reason: string) => `refused: ${reason}`,
}));
vi.mock('./codes.server.js', () => ({
  normalizeEmail: (email: string) => email.trim().toLowerCase(),
  consumeCode: async () => true,
  consumeNonce: async () => true,
}));
vi.mock('./throttle.server.js', () => ({
  mayTryCode: async () => true,
  recordWrongCode: async () => {},
}));
vi.mock('./verification.server.js', () => ({ dbEnsurePrimaryEmail: async () => {} }));
vi.mock('./addresses.server.js', () => ({ dbAddConfirmedEmailAddress: db.upsert }));
vi.mock('../common.server.js', () => ({
  dbCreateUserWithPrimaryLinkedAccount: db.create,
  dbGetUserById: db.getUser,
  dbUpdateUser: async () => {},
}));
vi.mock('../../../cookies.server.js', () => ({ getSetProviderCookie: () => 'cookie' }));
vi.mock('../../../backend/services/slack.server.js', () => ({
  $sendSlackNotification: async () => {},
  SlackEventType: { USER_CREATED: 'USER_CREATED' },
}));
vi.mock('../../../backend/services/analytics/segment.server.js', () => ({
  AnalyticsContext: class {
    identifyEvent = async () => {};
    trackEvent = async () => {};
    flush = async () => {};
  },
  addSegmentAnalytics: () => {},
}));
vi.mock('@curvenote/scms-core/server', () => ({
  TrackEvent: { USER_SIGNED_UP: 'signed-up', USER_LOGGED_IN: 'logged-in' },
}));

const { registerEmailStrategy } = await import('./register.server.js');

const config = {
  api: { authCookieSecret: 'register-test-secret' },
  auth: { email: { allowLogin: true, provisionNewUser: true } },
} as any;

function enterCode(email = 'new-person@example.com') {
  const auth = new Authenticator<any>();
  registerEmailStrategy(config, auth);
  return auth.authenticate(
    'email',
    new Request('http://localhost/auth/email', {
      method: 'POST',
      body: new URLSearchParams({ intent: 'code', email, code: '123456' }),
    }),
  );
}

const taken = () => Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  db.create.mockReset();
  db.upsert.mockReset();
  db.getUser.mockReset();
});

describe('registerEmailStrategy', () => {
  it('signs up a new address with a new pending account, signed in by email', async () => {
    decision.current = { kind: 'provision' };
    db.create.mockResolvedValue({ id: 'u-new' });
    db.getUser.mockResolvedValue({
      id: 'u-new',
      primaryProvider: 'email',
      pending: true,
      ready_for_approval: false,
    });

    const user = await enterCode('New-Person@Example.com');

    expect(db.create).toHaveBeenCalledWith({
      email: 'new-person@example.com',
      primaryProvider: 'email',
      profile: { id: 'new-person@example.com', email: 'new-person@example.com' },
    });
    expect(user).toMatchObject({
      userId: 'u-new',
      provider: 'email',
      primaryProvider: 'email',
      pending: true,
    });
  });

  it('refuses a sign-up when another account confirmed the address a moment ago', async () => {
    decision.current = { kind: 'provision' };
    db.create.mockRejectedValue(taken());

    await expect(enterCode()).rejects.toMatchObject({
      name: 'EmailSignInError',
      message: 'This address already signs in to another account.',
    });
    expect(db.getUser).not.toHaveBeenCalled();
  });

  it('refuses turning email sign-in on for a verified address another account got first', async () => {
    decision.current = { kind: 'sign-in', user: { id: 'u-google' }, link: true };
    db.upsert.mockRejectedValue(taken());

    await expect(enterCode()).rejects.toMatchObject({
      name: 'EmailSignInError',
      message: 'This address already signs in to another account.',
    });
  });

  it('lets any other database error through as it is', async () => {
    decision.current = { kind: 'provision' };
    const down = new Error('connection lost');
    db.create.mockRejectedValue(down);

    await expect(enterCode()).rejects.toBe(down);
  });

  it('makes no account when the decision is a refusal', async () => {
    decision.current = { kind: 'refuse', reason: 'blocked' };

    await expect(enterCode()).rejects.toMatchObject({
      name: 'EmailSignInError',
      message: 'refused: blocked',
    });
    expect(db.create).not.toHaveBeenCalled();
  });
});
