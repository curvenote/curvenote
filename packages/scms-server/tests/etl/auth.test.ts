/* eslint-disable import/no-extraneous-dependencies */
/**
 * Who `authorizeEtlSite` (`src/backend/etl/auth.server.ts`) lets register works on a
 * site through `POST /v1/etl/register-work`.
 *
 * It loads the user as every route does (`getUserById`) and asks
 * `userHasSiteScopes(user, [site:submissions:create, site:submissions:publishing], site.id)`: a
 * site ADMIN holds both, MEMBER does not hold publishing, and a system admin passes through the
 * bypass. `userHasSiteScope` reads no custom role, so a custom role holding both scopes raw is
 * refused. The bypass reads the ADMIN `SystemRoleScope` row, not the code default (identical
 * while the row holds `system:admin`, as the seed's does).
 *
 * The bearer token check is mocked (it returns the token as the user id); the database is a small
 * in-memory fake.
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { SiteRole, SystemRole } from '@curvenote/scms-db';
import { site as siteScopes } from '@curvenote/scms-core/server';
import { caught, makeUser, users, type FixtureUser } from '../../src/testing/index.js';

const db = vi.hoisted(() => ({
  users: new Map<string, any>(),
  systemRoleScopes: new Map<string, string[]>(),
}));

const SITE = { id: 'site-etl', name: 'etl-site', external: false };

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => ({ api: {}, app: {} })),
}));
vi.mock('../../src/modules/auth/auth.server.js', () => ({
  authenticatorFactory: vi.fn(async () => ({})),
}));
vi.mock('../../src/session.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  sessionStorageFactory: vi.fn(async () => ({})),
}));
vi.mock('../../src/backend/jwt.context.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  decodeTokenPayload: vi.fn(() => ({ iss: 'https://scms.test/v1/tokens/session' })),
}));
vi.mock('../../src/backend/loaders/tokens/session.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  validateSessionJWT: vi.fn((_ctx: unknown, token: string) => ({ userId: token })),
}));
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const user = db.users.get(where.id);
        if (!user) return null;
        // the row as the database holds it: getUserById adds system_scopes
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { system_scopes, ...row } = user;
        return structuredClone(row);
      }),
    },
    systemRoleScope: {
      findUnique: vi.fn(async ({ where }: { where: { role: string } }) => {
        const scopes = db.systemRoleScopes.get(where.role);
        return scopes
          ? { role: where.role, scopes, date_created: null, date_modified: null }
          : null;
      }),
    },
    site: {
      findUnique: vi.fn(async ({ where, select }: { where: { name: string }; select?: any }) => {
        if (where.name !== SITE.name) return null;
        const row: Record<string, unknown> = { ...SITE };
        if (select?.site_users) {
          // a membership lookup: the caller's ADMIN row on the site, if any
          const userId = select.site_users.where?.user_id;
          const role = select.site_users.where?.role;
          const user = db.users.get(userId);
          row.site_users = (user?.site_roles ?? [])
            .filter((r: any) => r.site_id === SITE.id && (!role || r.role === role))
            .map((r: any) => ({ id: r.id }));
        }
        return row;
      }),
    },
  })),
}));

const { authorizeEtlSite } = await import('../../src/backend/etl/auth.server.js');

function add(user: FixtureUser) {
  db.users.set(user.id, user);
  return user;
}

function request(userId: string) {
  return new Request('https://scms.test/v1/etl/register-work', {
    method: 'POST',
    headers: { Authorization: `Bearer ${userId}` },
  });
}

async function statusOf(user: FixtureUser): Promise<number | 'ok'> {
  const thrown = await caught(() => authorizeEtlSite(request(user.id), SITE.name));
  if (thrown === undefined) return 'ok';
  if (thrown instanceof Response) return thrown.status;
  throw thrown;
}

const etlSite = { id: SITE.id, name: SITE.name };

beforeEach(() => {
  db.users.clear();
  db.systemRoleScopes.clear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('authorizeEtlSite', () => {
  test('site ADMIN passes', async () => {
    const admin = add(users.siteAdmin(etlSite));
    expect(await statusOf(admin)).toBe('ok');
    const { auth, site } = await authorizeEtlSite(request(admin.id), SITE.name);
    expect(auth).toEqual({ userId: admin.id, systemRole: SystemRole.USER });
    expect(site).toEqual({ id: SITE.id, name: SITE.name });
  });

  test('site MEMBER is refused 401 as today', async () => {
    expect(await statusOf(add(users.siteMember(etlSite)))).toBe(401);
  });

  test('a user with no role on the site is refused 401 as today', async () => {
    expect(await statusOf(add(users.user()))).toBe(401);
    expect(await statusOf(add(users.siteAdmin({ id: 'site-other', name: 'other' })))).toBe(401);
  });

  test('system admin passes', async () => {
    db.systemRoleScopes.set(SystemRole.ADMIN, ['system:admin']);
    expect(await statusOf(add(users.systemAdmin()))).toBe('ok');
  });

  test('system admin passes on the code default when there is no ADMIN row', async () => {
    expect(await statusOf(add(users.systemAdmin()))).toBe('ok');
  });

  test('a custom role holding both scopes raw is refused, as today', async () => {
    const custom = add(users.customRole([siteScopes.submissions.create, siteScopes.publishing]));
    expect(await statusOf(custom)).toBe(401);
  });

  test('a disabled or pending user is refused 401, and a missing site is 404, as today', async () => {
    expect(
      await statusOf(
        add(makeUser({ disabled: true, site_roles: [{ site: etlSite, role: SiteRole.ADMIN }] })),
      ),
    ).toBe(401);
    expect(
      await statusOf(
        add(makeUser({ pending: true, site_roles: [{ site: etlSite, role: SiteRole.ADMIN }] })),
      ),
    ).toBe(401);
    // an API token here skips /v1/login, so this check is the only one it meets
    expect(
      await statusOf(
        add(
          makeUser({
            ready_for_approval: true,
            site_roles: [{ site: etlSite, role: SiteRole.ADMIN }],
          }),
        ),
      ),
    ).toBe(401);
    const admin = add(users.siteAdmin(etlSite));
    const thrown = (await caught(() => authorizeEtlSite(request(admin.id), 'missing'))) as Response;
    expect(thrown.status).toBe(404);
  });

  test('a system admin whose ADMIN row does not hold system:admin is refused', async () => {
    db.systemRoleScopes.set(SystemRole.ADMIN, ['app:platform:admin']);
    expect(await statusOf(add(users.systemAdmin()))).toBe(401);
  });
});
