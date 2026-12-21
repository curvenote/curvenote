/* eslint-disable import/no-extraneous-dependencies */
/**
 * System → Database asks for `system:database:read`, like every other System screen. The screen's scope
 * has to carry the gate on its own, without the `system:admin` half of `withAppSystemContext`
 * (`packages/scms-server/src/backend/context.server.ts`).
 *
 * This runs the loader against a `withAppSystemContext` that checks the scopes it is
 * given, and nothing else: without the scope the request is redirected to /app, and with it the
 * loader runs. `system.scopes.test.ts` sweeps the same check across every System screen; this file
 * is the screen's own, next to the route it guards.
 */
import { describe, expect, test, vi } from 'vitest';
import { redirect } from 'react-router';
import { SystemRole } from '@curvenote/scms-db';
import type * as ScmsDb from '@curvenote/scms-db';
import { scopes } from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';
import { makeUser, routeCtx, type FixtureUser } from '@curvenote/scms-server/testing';

const state = vi.hoisted(() => ({ user: undefined as unknown }));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsServer>();
  return {
    ...actual,
    // the scopes the handler asks for decide, with no admin bypass behind them
    withAppSystemContext: vi.fn(
      async (_args: unknown, asked: string[], opts?: { redirectTo?: string }) => {
        if (!actual.userHasScopes(state.user as FixtureUser, asked)) {
          if (opts?.redirectTo) throw redirect(opts.redirectTo);
          throw new Response(null, { status: 403 });
        }
        return routeCtx({ user: state.user as FixtureUser });
      },
    ),
    getPrismaClient: vi.fn(async () => ({}) as never),
  };
});

vi.mock('@curvenote/scms-db', async (importOriginal) => ({
  ...(await importOriginal<typeof ScmsDb>()),
  checkDatabaseTls: vi.fn(async () => ({ ok: false as const, error: 'ECONNREFUSED' })),
}));

const { loader } = await import('./route');

const request = () => new Request('http://localhost/app/system/database');

describe('System → Database asks for system:database:read', () => {
  test('a user without the scope is redirected to /app', async () => {
    state.user = makeUser({ system_role: SystemRole.USER, system_scopes: [] });
    const refused = await loader({ request: request() } as never).catch(
      (thrown: unknown) => thrown,
    );
    expect(refused).toBeInstanceOf(Response);
    expect((refused as Response).status).toBe(302);
    expect((refused as Response).headers.get('Location')).toBe('/app');
  });

  test('an admin who holds the scope reaches the page', async () => {
    state.user = makeUser({
      system_role: SystemRole.ADMIN,
      system_scopes: [scopes.system.database.read],
    });
    const status = await loader({ request: request() } as never);
    expect(status.level).toBe('failed');
  });
});
