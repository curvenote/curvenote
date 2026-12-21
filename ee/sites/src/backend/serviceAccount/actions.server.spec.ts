// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type * as ScmsServer from '@curvenote/scms-server';
import { site as siteScopes } from '@curvenote/scms-core';

const mocks = vi.hoisted(() => ({
  scopes: new Set<string>(),
  dbGetSiteServiceAccount: vi.fn(),
  dbCreateSiteServiceAccount: vi.fn(),
  dbDeleteSiteServiceAccount: vi.fn(),
  dbListTokensForUser: vi.fn(),
  dbCreateTokenForUser: vi.fn(),
  dbDeleteTokensForUser: vi.fn(),
  notify: vi.fn(),
}));

vi.mock('./db.server.js', () => ({
  dbGetSiteServiceAccount: mocks.dbGetSiteServiceAccount,
  dbCreateSiteServiceAccount: mocks.dbCreateSiteServiceAccount,
  dbDeleteSiteServiceAccount: mocks.dbDeleteSiteServiceAccount,
  dbListTokensForUser: mocks.dbListTokensForUser,
  dbCreateTokenForUser: mocks.dbCreateTokenForUser,
  dbDeleteTokensForUser: mocks.dbDeleteTokensForUser,
}));
vi.mock('./notify.server.js', () => ({
  notifySiteServiceAccountCreated: mocks.notify,
  notifySiteServiceAccountDeleted: mocks.notify,
  notifySiteServiceAccountTokenCreated: mocks.notify,
  notifySiteServiceAccountTokenDeleted: mocks.notify,
}));
vi.mock('@curvenote/scms-server', async (importOriginal) => ({
  ...(await importOriginal<typeof ScmsServer>()),
  userHasSiteScope: (_user: unknown, scope: string) => mocks.scopes.has(scope),
  createUserToken: () => 'signed-token',
}));

const { actionServiceAccount } = await import('./actions.server.js');

const ctx = {
  user: { id: 'u-me' },
  site: { id: 's-1', name: 'test-site', title: 'Test Site' },
  $config: { api: {} },
} as unknown as ScmsServer.SiteContextWithUser;

const account = { id: 'u-service', display_name: 'Test Site Service Account' };
const NOW = new Date().toISOString();
const row = (id: string, description: string) => ({
  id,
  description,
  date_created: NOW,
  date_expires: null,
  date_last_used: null,
});

function read(result: any) {
  if (result?.type === 'DataWithResponseInit') {
    return { status: result.init?.status, ...result.data };
  }
  return result;
}

function form(entries: Record<string, string | string[]>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) {
    for (const value of [v].flat()) fd.append(k, value);
  }
  return fd;
}

const allow = (...scopes: string[]) => {
  mocks.scopes.clear();
  for (const s of scopes) mocks.scopes.add(s);
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.dbGetSiteServiceAccount.mockResolvedValue(account);
  mocks.dbListTokensForUser.mockResolvedValue([]);
});

describe('each form action checks its own service account scope', () => {
  const cases: [string, Record<string, string | string[]>, string][] = [
    ['create-account', { role: 'SUBMITTER' }, siteScopes.serviceAccount.create],
    ['delete-account', {}, siteScopes.serviceAccount.delete],
    [
      'create',
      { description: 'CI', expiry: 'NINETY_DAYS' },
      siteScopes.serviceAccount.tokens.create,
    ],
    ['delete', { tokenId: 't-1' }, siteScopes.serviceAccount.tokens.delete],
  ];

  test.each(cases)('%s is refused without its scope', async (formAction, fields, scope) => {
    // Every other service account scope, but not this one, and none of the users scopes.
    allow(
      ...Object.values(siteScopes.serviceAccount)
        .flatMap((s) => (typeof s === 'string' ? [s] : Object.values(s)))
        .filter((s) => s !== scope),
    );
    const result = read(await actionServiceAccount(ctx, form({ formAction, ...fields })));
    expect(result.status).toBe(403);
    expect(result.error.type).toBe('general');
  });
});

describe('the account', () => {
  test('is made with the role chosen', async () => {
    allow(siteScopes.serviceAccount.create);
    mocks.dbGetSiteServiceAccount.mockResolvedValue(null);
    mocks.dbCreateSiteServiceAccount.mockResolvedValue(account);
    const result = await actionServiceAccount(
      ctx,
      form({ formAction: 'create-account', role: 'ADMIN' }),
    );
    expect(read(result)).toEqual({ ok: true, userId: 'u-service' });
    expect(mocks.dbCreateSiteServiceAccount).toHaveBeenCalledWith(
      { id: 's-1', name: 'test-site', title: 'Test Site' },
      'ADMIN',
    );
  });

  test('is never a Site Editor', async () => {
    allow(siteScopes.serviceAccount.create);
    mocks.dbGetSiteServiceAccount.mockResolvedValue(null);
    const result = await actionServiceAccount(
      ctx,
      form({ formAction: 'create-account', role: 'MEMBER' }),
    );
    expect(read(result).status).toBe(400);
    expect(mocks.dbCreateSiteServiceAccount).not.toHaveBeenCalled();
  });

  test('is one per site', async () => {
    allow(siteScopes.serviceAccount.create);
    const result = await actionServiceAccount(
      ctx,
      form({ formAction: 'create-account', role: 'SUBMITTER' }),
    );
    expect(read(result)).toMatchObject({ status: 400, error: { type: 'general' } });
  });

  test('is deleted with its tokens', async () => {
    allow(siteScopes.serviceAccount.delete);
    const result = await actionServiceAccount(ctx, form({ formAction: 'delete-account' }));
    expect(read(result)).toEqual({ ok: true });
    expect(mocks.dbDeleteSiteServiceAccount).toHaveBeenCalledWith('s-1', 'u-service');
  });
});

describe('its tokens', () => {
  test('are made like API tokens: an expiry, and the secret once', async () => {
    allow(siteScopes.serviceAccount.tokens.create);
    mocks.dbCreateTokenForUser.mockResolvedValue(row('t-1', 'CI'));
    const result = read(
      await actionServiceAccount(
        ctx,
        form({ formAction: 'create', description: ' CI ', expiry: 'NINETY_DAYS' }),
      ),
    );
    expect(result).toMatchObject({ token: 'signed-token', id: 't-1', description: 'CI' });
    const [, name, expires] = mocks.dbCreateTokenForUser.mock.calls[0]!;
    expect(name).toBe('CI');
    expect(expires).toEqual(expect.any(String));
  });

  test('need a name the account doesn’t already use', async () => {
    allow(siteScopes.serviceAccount.tokens.create);
    mocks.dbListTokensForUser.mockResolvedValue([row('t-0', 'Ci')]);
    const result = read(
      await actionServiceAccount(
        ctx,
        form({ formAction: 'create', description: 'CI', expiry: 'NINETY_DAYS' }),
      ),
    );
    expect(result.status).toBe(400);
    expect(mocks.dbCreateTokenForUser).not.toHaveBeenCalled();
  });

  test('take only the expiries API tokens offer', async () => {
    allow(siteScopes.serviceAccount.tokens.create);
    const result = read(
      await actionServiceAccount(
        ctx,
        form({ formAction: 'create', description: 'CI', expiry: 'FIVE_MINUTES' }),
      ),
    );
    expect(result.status).toBe(400);
  });

  test('are revoked several at once, only the account’s own', async () => {
    allow(siteScopes.serviceAccount.tokens.delete);
    mocks.dbDeleteTokensForUser.mockResolvedValue({ count: 2 });
    const result = await actionServiceAccount(
      ctx,
      form({ formAction: 'delete', tokenId: ['t-1', 't-2'] }),
    );
    expect(read(result)).toEqual({ count: 2 });
    expect(mocks.dbDeleteTokensForUser).toHaveBeenCalledWith('u-service', ['t-1', 't-2']);
  });
});

test('an unknown form action fails in the same shape', async () => {
  allow();
  const result = read(await actionServiceAccount(ctx, form({ formAction: 'rename' })));
  expect(result).toMatchObject({ status: 400, error: { type: 'general' } });
});
