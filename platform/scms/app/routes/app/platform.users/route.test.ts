/* eslint-disable import/no-extraneous-dependencies */
/**
 * `toggle-disabled` on /app/platform/users.
 *
 * Only a holder of system:users:manage may disable an ADMIN or SYSTEM_SERVICE user or the
 * submissions service account (403 otherwise); enabling is not restricted. Disabling the last
 * active admin is refused (409). While a system admin passes every check through `system:admin`,
 * it holds system:users:manage, so the refusal is for actors without `system:admin` (a platform
 * admin).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import type * as ScmsServer from '@curvenote/scms-server';
import { routeCtx, users, TEST_IDS, type FixtureUser } from '@curvenote/scms-server/testing';

const { session, writes, errors, dbToggleUserDisabled, dbRejectUser, dbGetUserSystemRole } =
  vi.hoisted(() => {
    const writeLog: string[] = [];
    const errorClasses = { NotAllowed: Error as new () => Error };
    const getUserSystemRole = vi.fn(
      async (id: string): Promise<{ id: string; system_role: string } | null> => ({
        id,
        system_role: 'USER',
      }),
    );
    // As the real ones: the target is read inside the transaction, as locked,
    // and the route's may-disable guard decides there, before any write
    async function guarded(
      id: string,
      mayDisable: ((t: { id: string; system_role: string }) => boolean) | undefined,
    ) {
      const row = await getUserSystemRole(id);
      if (row && mayDisable && !mayDisable(row)) throw new errorClasses.NotAllowed();
    }
    return {
      session: { user: undefined as unknown },
      writes: writeLog,
      errors: errorClasses,
      dbGetUserSystemRole: getUserSystemRole,
      dbToggleUserDisabled: vi.fn(
        async (id: string, disabled: boolean, _actor: string, mayDisable?: any) => {
          if (disabled) await guarded(id, mayDisable);
          writeLog.push(`toggle ${id}`);
          return { id, disabled };
        },
      ),
      dbRejectUser: vi.fn(async (id: string, _actor: string, mayDisable?: any) => {
        await guarded(id, mayDisable);
        writeLog.push(`reject ${id}`);
        return { id };
      }),
    };
  });

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsServer>();
  return {
    ...actual,
    // As the real wrapper: a platform admin, or a system admin through the bypass
    withAppPlatformAdminContext: vi.fn(async () => {
      if (!actual.userHasScope(session.user as any, 'app:platform:admin')) {
        throw new Response(null, { status: 403 });
      }
      return routeCtx({ user: session.user as FixtureUser });
    }),
  };
});

vi.mock('./db.server', () => ({
  approveAndNotifyUser: vi.fn(),
  dbCountUsers: vi.fn(),
  dbGetUsers: vi.fn(),
  dbRejectUser,
  dbToggleUserDisabled,
  dbGetUserSystemRole,
  runPlatformUserAnalytics: vi.fn(async () => {}),
}));

import { DisableNotAllowedError, LastAdminError } from '@curvenote/scms-server';
import { action } from './route';

errors.NotAllowed = DisableNotAllowedError;

function reject(userId: string) {
  const body = new FormData();
  body.set('intent', 'reject-user');
  body.set('userId', userId);
  const request = new Request('http://localhost/app/platform/users', { method: 'POST', body });
  return action({ request, params: {}, context: {} } as any);
}

function toggle(userId: string, disabled: boolean) {
  const body = new FormData();
  body.set('intent', 'toggle-disabled');
  body.set('userId', userId);
  body.set('disabled', String(disabled));
  const request = new Request('http://localhost/app/platform/users', { method: 'POST', body });
  return action({ request, params: {}, context: {} } as any);
}

const statusOf = (result: unknown) => (result as { init?: { status?: number } }).init?.status;
const dataOf = (result: unknown) => (result as { data?: unknown }).data;

function target(system_role: SystemRole) {
  dbGetUserSystemRole.mockImplementation(async (id: string) => ({ id, system_role }));
}

describe('platform.users toggle-disabled', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writes.length = 0;
    target(SystemRole.USER);
  });

  it.each([SystemRole.ADMIN, SystemRole.SYSTEM_SERVICE])(
    'disabling a %s user by a platform admin returns 403 and changes nothing',
    async (role) => {
      session.user = users.platformAdmin();
      target(role);
      const result = await toggle('target-user', true);
      expect(statusOf(result)).toBe(403);
      expect(dataOf(result)).toEqual({
        error: { type: 'general', message: expect.stringContaining('system:users:manage') },
      });
      expect(writes).toEqual([]);
    },
  );

  it('disabling the submissions service account by a platform admin returns 403', async () => {
    session.user = users.platformAdmin();
    target(SystemRole.USER);
    const result = await toggle(TEST_IDS.serviceAccount, true);
    expect(statusOf(result)).toBe(403);
    expect(writes).toEqual([]);
  });

  it('a platform admin still disables a USER, and still enables an admin', async () => {
    session.user = users.platformAdmin();
    expect(await toggle('a-user', true)).toMatchObject({ success: true });
    expect(dbToggleUserDisabled).toHaveBeenLastCalledWith(
      'a-user',
      true,
      (session.user as FixtureUser).id,
      expect.any(Function),
    );
    target(SystemRole.ADMIN);
    expect(await toggle('an-admin', false)).toMatchObject({ success: true });
    expect(dbToggleUserDisabled).toHaveBeenLastCalledWith(
      'an-admin',
      false,
      (session.user as FixtureUser).id,
      expect.any(Function),
    );
  });

  it('a system admin disables another admin', async () => {
    session.user = users.systemAdmin();
    target(SystemRole.ADMIN);
    expect(await toggle('an-admin', true)).toMatchObject({ success: true });
    expect(dbToggleUserDisabled).toHaveBeenCalledTimes(1);
  });

  // The guard runs in the transaction that writes, on the target as it reads there
  it('the may-disable guard is handed to the transaction, not checked before it', async () => {
    session.user = users.platformAdmin();
    target(SystemRole.ADMIN);
    const result = await toggle('an-admin', true);
    expect(statusOf(result)).toBe(403);
    expect(dbToggleUserDisabled).toHaveBeenCalledTimes(1);
    expect(dbToggleUserDisabled.mock.calls[0][3]).toBeTypeOf('function');
    expect(writes).toEqual([]);
  });

  it('disabling the last active admin returns 409', async () => {
    session.user = users.systemAdmin();
    target(SystemRole.ADMIN);
    dbToggleUserDisabled.mockRejectedValueOnce(new LastAdminError('the last active admin'));
    const result = await toggle('last-admin', true);
    expect(statusOf(result)).toBe(409);
    expect(dataOf(result)).toEqual({
      error: { type: 'general', message: expect.stringMatching(/last active admin/i) },
    });
  });
});

// Rejecting a user disables them, so the same guards apply
describe('platform.users reject-user', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writes.length = 0;
    target(SystemRole.USER);
  });

  it.each([SystemRole.ADMIN, SystemRole.SYSTEM_SERVICE])(
    'rejecting a %s user by a platform admin returns 403 and changes nothing',
    async (role) => {
      session.user = users.platformAdmin();
      target(role);
      const result = await reject('target-user');
      expect(statusOf(result)).toBe(403);
      expect(dataOf(result)).toEqual({
        error: { type: 'general', message: expect.stringContaining('system:users:manage') },
      });
      expect(writes).toEqual([]);
    },
  );

  it('a platform admin still rejects a USER; a system admin rejects an admin', async () => {
    session.user = users.platformAdmin();
    expect(await reject('a-user')).toMatchObject({ success: true });
    session.user = users.systemAdmin();
    target(SystemRole.ADMIN);
    expect(await reject('an-admin')).toMatchObject({ success: true });
    expect(writes).toEqual(['reject a-user', 'reject an-admin']);
  });

  it('rejecting the last active admin returns 409', async () => {
    session.user = users.systemAdmin();
    dbRejectUser.mockRejectedValueOnce(new LastAdminError('the last active admin'));
    const result = await reject('last-admin');
    expect(statusOf(result)).toBe(409);
  });
});
