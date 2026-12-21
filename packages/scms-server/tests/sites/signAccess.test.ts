/* eslint-disable import/no-extraneous-dependencies */
/**
 * `POST /v1/sites/:siteName/sign` signs a 24-hour CDN
 * URL-prefix policy only for a prefix the caller may read on this site.
 *
 * The prefix must be an https URL on exactly a configured private CDN host (no substring match),
 * with no port, credentials, query or dot segments, whose first path segment is a work version's
 * `cdn_key` (a UUID) followed by `/`: never the CDN root or a shorter prefix. Every work version
 * that uses that key must be one the caller may read on this site: a version of a submission to
 * this site that they submitted or whose site submissions they may read, a version of the site's
 * content work, or a version of a work they may read. One of them must be on the requested host.
 * A job handshake never signs (no worker calls `/sign`; under `off` and `log` its user is the
 * service account).
 *
 * The server signs private content itself with `signCdnHost` / `signPrivateUrls`, over
 * `<cdn>/<cdn_key>/`. That is the shape a legitimate caller sends, and it is what the
 * "still works" cases use.
 *
 * Contexts come from the real `withSecureSiteContext` given real signed credentials from
 * `@curvenote/scms-server/testing`. Only the config, session store, database and `dbGetSite` are
 * mocked. The route test in platform/scms/app/routes/api/v1.sites.$siteName.sign.test.ts
 * mocks this helper.
 */
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { SiteRole, SystemRole, WorkRole } from '@curvenote/scms-db';
import { argsFor, caught, legacy, testConfig, userToken, users } from '../../src/testing/index.js';

type Row = Record<string, any>;

const db = vi.hoisted(() => ({
  config: undefined as any,
  users: new Map<string, Row>(),
  sites: new Map<string, Row>(),
  workVersions: [] as Row[],
  workUsers: [] as Row[],
}));

function matches(row: Row, where: Row | undefined) {
  if (!where) return false;
  const keys = Object.keys(where);
  if (keys.length === 0) return false;
  return keys.every((key) => row[key] === where[key]);
}

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => db.config),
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
    user: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => db.users.get(where.id) ?? null),
    },
    job: {
      findUnique: vi.fn(async () => null),
    },
    workVersion: {
      findMany: vi.fn(async ({ where }: { where: Row }) =>
        db.workVersions.filter((r) => r.cdn_key === where.cdn_key),
      ),
    },
    workUser: {
      findMany: vi.fn(async ({ where }: { where: Row }) =>
        db.workUsers.filter((r) => matches(r, where)),
      ),
    },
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
vi.mock('../../src/backend/loaders/sites/get.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbGetSite: vi.fn(async (name: string) => db.sites.get(name) ?? null),
}));

import { withSecureSiteContext } from '../../src/backend/context.site.secure.server.js';
import { assertSignablePrefixForSite } from '../../src/backend/loaders/sites/signAccess.server.js';

const HOST = 'prv.scms.test';
const PRV = `https://${HOST}/`;
const PUB = 'https://pub.scms.test/';

const SITE = {
  id: 'site-1',
  name: 'test-site',
  title: 'Test Site',
  private: true,
  restricted: true,
  external: false,
  metadata: {},
  content_id: 'work-content',
};
const OTHER_SITE = { ...SITE, id: 'site-2', name: 'other-site', content_id: 'work-other-content' };

const OWN_KEY = '0190c3a4-0000-7000-8000-000000000001'; // a submission to test-site by "author"
const OTHER_KEY = '0190c3a4-0000-7000-8000-000000000002'; // a submission to other-site
const CONTENT_KEY = '0190c3a4-0000-7000-8000-000000000003'; // test-site's content work
const PUB_KEY = '0190c3a4-0000-7000-8000-000000000004'; // a test-site submission on the public CDN
const UNUSED_KEY = '0190c3a4-0000-7000-8000-00000000000f';

function siteRole(site: Row, role: SiteRole, userId: string) {
  return { id: `sr-${userId}-${site.id}`, user_id: userId, site_id: site.id, role, site };
}

function userRow(
  id: string,
  opts: { system_role?: SystemRole; site_roles?: [Row, SiteRole][] } = {},
) {
  return {
    id,
    email: `${id}@scms.test`,
    display_name: id,
    system_role: opts.system_role ?? SystemRole.USER,
    disabled: false,
    pending: false,
    ready_for_approval: false,
    site_roles: (opts.site_roles ?? []).map(([site, role]) => siteRole(site, role, id)),
    work_roles: [],
    linkedAccounts: [],
    roles: [],
  };
}

/** A work version with its submission versions, as `assertSignablePrefixForSite` selects it. */
function addVersion(
  work_id: string,
  cdn: string | null,
  cdn_key: string,
  submissions: { site_id: string; submitted_by_id: string }[] = [],
) {
  db.workVersions.push({
    id: `wv-${db.workVersions.length}`,
    work_id,
    cdn,
    cdn_key,
    submissionVersions: submissions.map((submission) => ({ submission })),
  });
}

const bearer = (token: string) => `Bearer ${token}`;

/** The context `POST /v1/sites/:siteName/sign` gets. */
function as(authorization: string, siteName = SITE.name) {
  return withSecureSiteContext(
    argsFor('POST', `/v1/sites/${siteName}/sign`, { authorization, params: { siteName } }),
  );
}
const asUser = (userId: string, siteName?: string) =>
  as(bearer(userToken(db.users.get(userId) as any)), siteName);

/** The URL to sign, or the status of the thrown Response. */
async function sign(ctx: any, baseUrl: string): Promise<string | number> {
  let result: string | undefined;
  const thrown = await caught(async () => {
    result = await assertSignablePrefixForSite(ctx, baseUrl);
  });
  if (thrown === undefined) return result!;
  if (thrown instanceof Response) return thrown.status;
  throw thrown;
}

beforeEach(() => {
  db.config = testConfig({ api: { handshakeRouteGuard: 'log' } });
  db.config.api.privateCDNSigningInfo = {
    [HOST]: { keyName: 'prv-key', key: Buffer.from('secret').toString('base64') },
  };
  db.users.clear();
  db.sites.clear();
  db.workVersions.length = 0;
  db.workUsers.length = 0;
  db.sites.set(SITE.name, SITE);
  db.sites.set(OTHER_SITE.name, OTHER_SITE);
  db.users.set('sa-1', users.serviceAccount());
  // Submitters to test-site: "author" submitted the OWN_KEY submission, "submitter" did not
  db.users.set('author', userRow('author', { site_roles: [[SITE, SiteRole.SUBMITTER]] }));
  db.users.set('submitter', userRow('submitter', { site_roles: [[SITE, SiteRole.SUBMITTER]] }));
  // test-site staff, who read every submission to it
  db.users.set('editor', userRow('editor', { site_roles: [[SITE, SiteRole.ADMIN]] }));
  // other-site staff who may also submit to test-site
  db.users.set(
    'other-editor',
    userRow('other-editor', {
      site_roles: [
        [OTHER_SITE, SiteRole.ADMIN],
        [SITE, SiteRole.SUBMITTER],
      ],
    }),
  );
  db.users.set('admin', userRow('admin', { system_role: SystemRole.ADMIN }));

  addVersion('work-own', PRV, OWN_KEY, [{ site_id: SITE.id, submitted_by_id: 'author' }]);
  addVersion('work-other', PRV, OTHER_KEY, [
    { site_id: OTHER_SITE.id, submitted_by_id: 'other-editor' },
  ]);
  addVersion('work-content', PRV, CONTENT_KEY);
  addVersion('work-pub', PUB, PUB_KEY, [{ site_id: SITE.id, submitted_by_id: 'author' }]);

  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('/sign signs only a prefix under a key the caller may read on this site', () => {
  test('/sign refuses the CDN root', async () => {
    const ctx = await asUser('editor');
    expect(await sign(ctx, PRV)).toBe(400);
    expect(await sign(ctx, `https://${HOST}`)).toBe(400);
  });

  test('/sign refuses a prefix shorter than a key, or one that is not a key', async () => {
    const ctx = await asUser('editor');
    expect(await sign(ctx, `${PRV}0190c3a4`)).toBe(400);
    expect(await sign(ctx, `${PRV}0190c3a4-0000-7000-8000-00000000000`)).toBe(400);
    expect(await sign(ctx, `${PRV}sub/`)).toBe(400);
    expect(await sign(ctx, `${PRV}tests/${OWN_KEY}/`)).toBe(400);
  });

  test("/sign refuses another site's submission key", async () => {
    expect(await sign(await asUser('editor'), `${PRV}${OTHER_KEY}/`)).toBe(403);
    // Staff of the other site, signing through test-site where they may submit
    expect(await sign(await asUser('other-editor'), `${PRV}${OTHER_KEY}/`)).toBe(403);
  });

  test('a key no work version uses is refused', async () => {
    expect(await sign(await asUser('editor'), `${PRV}${UNUSED_KEY}/`)).toBe(403);
  });

  test("theme/preview still works: the site's staff sign a submission's key as signCdnHost does", async () => {
    const ctx = await asUser('editor');
    expect(await sign(ctx, `${PRV}${OWN_KEY}/`)).toBe(`${PRV}${OWN_KEY}/`);
    expect(await sign(ctx, `${PRV}${OWN_KEY}/public/fig 1.png`)).toBe(
      `${PRV}${OWN_KEY}/public/fig%201.png`,
    );
    expect(await sign(ctx, `${PRV}${OWN_KEY}`)).toBe(`${PRV}${OWN_KEY}/`);
  });

  test('the submitter of a submission signs its key; another submitter to the site does not', async () => {
    expect(await sign(await asUser('author'), `${PRV}${OWN_KEY}/`)).toBe(`${PRV}${OWN_KEY}/`);
    expect(await sign(await asUser('submitter'), `${PRV}${OWN_KEY}/`)).toBe(403);
  });

  test('a reader of the work signs its key', async () => {
    db.workUsers.push({
      id: 'wu-1',
      user_id: 'submitter',
      work_id: 'work-own',
      role: WorkRole.VIEWER,
    });
    expect(await sign(await asUser('submitter'), `${PRV}${OWN_KEY}/`)).toBe(`${PRV}${OWN_KEY}/`);
  });

  test("the site's content work key is signed for anyone who may post to the site", async () => {
    expect(await sign(await asUser('submitter'), `${PRV}${CONTENT_KEY}/`)).toBe(
      `${PRV}${CONTENT_KEY}/`,
    );
  });

  test('a system admin signs any key on the site', async () => {
    expect(await sign(await asUser('admin'), `${PRV}${OWN_KEY}/`)).toBe(`${PRV}${OWN_KEY}/`);
  });

  test('a key another site also uses needs read on every version that uses it', async () => {
    // A submitter claims another site's key for a submission of their own to test-site
    addVersion('work-claim', PRV, OTHER_KEY, [{ site_id: SITE.id, submitted_by_id: 'submitter' }]);
    expect(await sign(await asUser('submitter'), `${PRV}${OTHER_KEY}/`)).toBe(403);
  });

  test('a key whose versions are on another CDN host is not signed on this one', async () => {
    expect(await sign(await asUser('editor'), `${PRV}${PUB_KEY}/`)).toBe(403);
  });

  test.each([
    ['disabled', { disabled: true }],
    ['pending', { pending: true }],
    ['waiting for approval', { ready_for_approval: true }],
  ])('a %s user who is site staff is refused 401', async (_, flags) => {
    // The site context lets the editor in; the account changes before /sign checks it
    const ctx = await asUser('editor');
    Object.assign(ctx.user!, flags);
    expect(await sign(ctx, `${PRV}${OWN_KEY}/`)).toBe(401);
  });

  test('a job handshake never signs', async () => {
    const ctx = await as(bearer(legacy.jobToken('job-1', 'CONVERTER_TASK')));
    expect(await sign(ctx, `${PRV}${OWN_KEY}/`)).toBe(403);
  });

  const malformed = [
    'not a url',
    `http://${HOST}/${OWN_KEY}/`,
    `https://evil.test/?h=${HOST}`,
    `https://evil.test/${HOST}/${OWN_KEY}/`,
    `https://${HOST}.evil.test/${OWN_KEY}/`,
    `https://evil.${HOST}/${OWN_KEY}/`,
    `https://${HOST}@evil.test/${OWN_KEY}/`,
    `https://user:pass@${HOST}/${OWN_KEY}/`,
    `https://${HOST}:8443/${OWN_KEY}/`,
    `https://${HOST}/${OWN_KEY}/?x=1`,
    `https://${HOST}/${OWN_KEY}/#x`,
    `https://${HOST}/${OWN_KEY}/../${OTHER_KEY}/`,
    `https://${HOST}/${OWN_KEY}/%2e%2e/${OTHER_KEY}/`,
    `https://${HOST}/${OWN_KEY}/./`,
    `https://${HOST}/${OWN_KEY}\\..\\${OTHER_KEY}/`,
    `https://${HOST}/${OWN_KEY}//x`,
    `https://${HOST}//${OWN_KEY}/`,
    `https://pub.scms.test/${OWN_KEY}/`,
  ];
  for (const baseUrl of malformed) {
    test(`${JSON.stringify(baseUrl)} is refused (400)`, async () => {
      expect(await sign(await asUser('editor'), baseUrl)).toBe(400);
    });
  }
});
