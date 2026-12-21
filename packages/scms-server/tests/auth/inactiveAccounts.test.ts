/* eslint-disable import/no-extraneous-dependencies */
/**
 * An account that may not use the API (disabled, pending, or waiting for approval) gets no
 * session from `POST /v1/login`, and a session it already holds is refused by `withAPISecureContext`.
 *
 * The real `login()` and `withAPISecureContext`, with real signed tokens. Only the config, session
 * store and database are mocked.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Context } from '@curvenote/scms-core';
import {
  argsFor,
  caught,
  testConfig,
  TEST_IDS,
  TEST_SECRETS,
  userToken,
  users,
  type FixtureUser,
} from '../../src/testing/index.js';

const state = vi.hoisted(() => ({
  config: undefined as any,
  user: undefined as any,
  tokenRow: undefined as any,
  touchToken: vi.fn(),
}));

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => state.config),
}));
vi.mock('../../src/modules/auth/auth.server.js', () => ({
  authenticatorFactory: vi.fn(async () => ({})),
}));
vi.mock('../../src/session.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  sessionStorageFactory: vi.fn(async () => ({
    getSession: vi.fn(async () => ({ get: () => undefined })),
    destroySession: vi.fn(async () => ''),
  })),
}));
vi.mock('../../src/backend/minimumClient.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  throwOnMinimumCurvenoteClientVersion: vi.fn(async () => undefined),
}));
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    user: { findFirst: vi.fn(async () => state.user), findUnique: vi.fn(async () => state.user) },
    userToken: { findFirst: vi.fn(async () => state.tokenRow), update: state.touchToken },
  })),
}));

vi.mock('../../src/backend/roles.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    getSystemRoleScopeConfig: vi.fn(async (role: string) => ({
      role,
      scopes: actual.getDefaultSystemRoleScopes(role),
      date_created: null,
      date_modified: null,
    })),
  };
});

import { login } from '../../src/backend/loaders/tokens/session.server.js';
import { withAPISecureContext } from '../../src/backend/context.server.js';
import { createUserToken } from '../../src/backend/sign.tokens.server.js';

const USER_TOKEN_ISSUER = `${TEST_IDS.origin}/v1/tokens/user`;
const USER_TOKEN_AUDIENCE = `${TEST_IDS.origin}/v1/login`;
const TOKEN_ID = 'token-1';

const INACTIVE: Record<string, () => FixtureUser> = {
  disabled: users.disabled,
  pending: users.pending,
  'waiting for approval': users.readyForApproval,
  'waiting for approval, still pending (as sign-up leaves it)': () => {
    const user = users.readyForApproval();
    user.pending = true;
    return user;
  },
};

/** A user API token as Settings › Tokens mints it, for `POST /v1/login`. */
function apiToken(user: FixtureUser) {
  return createUserToken(
    user,
    TOKEN_ID,
    USER_TOKEN_AUDIENCE,
    USER_TOKEN_ISSUER,
    'test token',
    `${TEST_IDS.origin}/v1/tokens/config`,
    TEST_SECRETS.jwtSigningSecret,
  );
}

function asLoggedIn(user: FixtureUser | null) {
  state.user = user;
  state.tokenRow = user ? { id: TOKEN_ID, user_id: user.id, description: 'test token' } : null;
}

const spies: ReturnType<typeof vi.spyOn>[] = [];

beforeEach(() => {
  state.config = testConfig({ api: { userTokenIssuer: USER_TOKEN_ISSUER } });
  state.touchToken.mockReset();
  for (const method of ['log', 'info', 'warn', 'error'] as const) {
    spies.push(vi.spyOn(console, method).mockImplementation(() => undefined));
  }
});
afterEach(() => {
  spies.splice(0).forEach((spy) => spy.mockRestore());
});

describe('POST /v1/login (login)', () => {
  const ctx = () => ({ $config: state.config }) as unknown as Context;

  test('an active user gets a session token, and the token is marked as used', async () => {
    const user = users.user();
    asLoggedIn(user);
    const session = await login(ctx(), `Bearer ${apiToken(user)}`);
    expect(typeof session).toBe('string');
    expect(state.touchToken).toHaveBeenCalledTimes(1);
  });

  test.each(Object.entries(INACTIVE))('a %s user gets 401 and no session', async (_, make) => {
    const user = make();
    asLoggedIn(user);
    const thrown = await caught(() => login(ctx(), `Bearer ${apiToken(user)}`));
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(401);
    expect(state.touchToken).not.toHaveBeenCalled();
  });

  test('a user who no longer exists gets 401, the same answer as an inactive one', async () => {
    const user = users.user();
    asLoggedIn(user);
    state.user = null;
    const thrown = await caught(() => login(ctx(), `Bearer ${apiToken(user)}`));
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(401);
  });
});

describe('withAPISecureContext with a session token', () => {
  const args = (user: FixtureUser) =>
    argsFor('GET', '/v1/my/user', { authorization: `Bearer ${userToken(user)}` });

  test('an active user is let through', async () => {
    const user = users.user();
    asLoggedIn(user);
    const secure = await withAPISecureContext(args(user));
    expect(secure.user.id).toBe(user.id);
  });

  test.each(Object.entries(INACTIVE))('a %s user is refused with 401', async (_, make) => {
    const user = make();
    asLoggedIn(user);
    const thrown = await caught(() => withAPISecureContext(args(user)));
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(401);
  });
});
