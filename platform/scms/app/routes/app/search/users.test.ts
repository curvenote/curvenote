/* eslint-disable import/no-extraneous-dependencies */
/**
 * POST /app/search/users searches only for a caller holding `app:users:search` (USER and
 * SERVICE hold it, a system admin passes through the bypass), checked before the form is read. A
 * real user whose system role is ANON holds no scope.
 *
 * The wrapper and the search are mocked; `requireScopes` is the built one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';

const withAppContext = vi.fn();
const dbSearchUsers = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return { ...actual, withAppContext };
});
vi.mock('./db.server', () => ({ dbSearchUsers }));

const { makeUser, users } = await import('@curvenote/scms-server/testing');
const { action } = await import('./users');

function search(query: string) {
  const body = new FormData();
  body.set('query', query);
  return {
    params: {},
    request: new Request('http://localhost/app/search/users', { method: 'POST', body }),
  } as never;
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    const result = (await promise) as { init?: { status?: number } } | undefined;
    return result?.init?.status ?? 200;
  } catch (thrown) {
    if (thrown instanceof Response) return thrown.status;
    throw thrown;
  }
}

describe('POST /app/search/users asks for app:users:search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbSearchUsers.mockResolvedValue([]);
  });

  it.each([
    ['USER', () => users.user()],
    ['SERVICE', () => makeUser({ system_role: SystemRole.SERVICE })],
    ['system admin', () => users.systemAdmin()],
  ])('search users searches for a %s', async (_label, make) => {
    withAppContext.mockResolvedValue({ user: make() });
    expect(await statusOf(action(search('abc')))).toBe(200);
    expect(dbSearchUsers).toHaveBeenCalledWith('abc');
  });

  it('search users returns 403 without app:users:search (a user whose system role is ANON)', async () => {
    withAppContext.mockResolvedValue({ user: makeUser({ system_role: SystemRole.ANON }) });
    expect(await statusOf(action(search('abc')))).toBe(403);
    expect(dbSearchUsers).not.toHaveBeenCalled();
  });

  it('a short query is still a 400 for a caller holding the scope', async () => {
    withAppContext.mockResolvedValue({ user: users.user() });
    expect(await statusOf(action(search('ab')))).toBe(400);
  });
});
