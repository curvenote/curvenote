/* eslint-disable import/no-extraneous-dependencies */
/**
 * `GET /v1/sites/:siteName/works/:workIdOrSlug/thumbnail` (the `sites.works.thumbnail`
 * loader). A work's published thumbnail is public. When the work has no published version, the
 * latest version's thumbnail needs a preview token for that version's submission (or the
 * work-version token for that version), or a signed-in user who may read the work (a work role)
 * or holds `site:submissions:read` on the site (a system admin passes). Anyone else gets what an
 * anonymous caller gets: the published thumbnail, or 404.
 *
 * The context comes from the real `withContext` and `withInsecureSiteContext`; preview tokens are
 * minted with the repo's own `createPreviewToken` / `createWorkVersionPreviewToken` and travel in
 * `?preview=`; users arrive as a real session token. Only the config, the session store, the
 * database and the byte-reading below the access check are faked.
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { SiteRole, SystemRole, WorkRole } from '@curvenote/scms-db';
import { argsFor, caught, testConfig, userToken } from '../../src/testing/index.js';

type Row = Record<string, any>;

const db = vi.hoisted(() => ({
  config: undefined as any,
  users: new Map<string, Record<string, any>>(),
  sites: new Map<string, Record<string, any>>(),
  /** Published rows, by `${siteId}/${workId}`. */
  published: new Map<string, Record<string, any>>(),
  /** Latest (unpublished) rows, by `${siteName}/${workId}`. */
  latest: new Map<string, Record<string, any>>(),
}));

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
    site: {
      findUnique: vi.fn(async ({ where }: { where: Row }) =>
        where?.name ? (db.sites.get(where.name) ?? null) : null,
      ),
    },
    submissionVersion: {
      // The latest version of a work on a site, by site name and work id
      findFirst: vi.fn(async ({ where }: { where: Row }) => {
        const siteName = where?.submission?.site?.name;
        const workId = where?.OR?.[0]?.work_version?.work_id;
        return db.latest.get(`${siteName}/${workId}`) ?? null;
      }),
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
vi.mock('../../src/backend/loaders/sites/submissions/published/resolve.server.js', () => ({
  dbGetPublishedThumbnailRow: vi.fn(
    async (siteId: string, workId: string) => db.published.get(`${siteId}/${workId}`) ?? null,
  ),
}));
// Below the access check: the bytes are the version's cdn_key, so a test sees which one it got
vi.mock('../../src/backend/thumbnail.server.js', () => ({
  resolveWorkVersionThumbnail: vi.fn(async (_ctx: unknown, wv: Row) => `THUMB:${wv.cdn_key}`),
}));

import { withInsecureSiteContext } from '../../src/backend/context.site.server.js';
import loadSiteWorkThumbnail from '../../src/backend/loaders/sites/works/thumbnail.server.js';
import {
  createPreviewToken,
  createWorkVersionPreviewToken,
} from '../../src/backend/sign.previews.server.js';

const config = testConfig({ api: { handshakeRouteGuard: 'enforce' } });
const PREVIEW_ISSUER: string = config.api.previewIssuer;
const PREVIEW_SECRET: string = config.api.previewSigningSecret;

const SITE = { id: 'site-1', name: 'test-site' };
const OTHER_SITE = { id: 'site-2', name: 'other-site' };
const WORK = 'work-1';

function addSite(site: Row) {
  db.sites.set(site.name, {
    ...site,
    title: site.name,
    private: false,
    restricted: false,
    metadata: {},
    submissionKinds: [],
    collections: [],
    domains: [],
    tags: [],
  });
}

function thumbnailRow(id: string, submissionId: string, workId: string) {
  return {
    id,
    status: 'PENDING',
    work_version: {
      id: `wv-${id}`,
      work_id: workId,
      cdn: 'https://cdn.test/',
      cdn_key: `key-${id}`,
      thumbnail: null,
    },
    submission: { id: submissionId, thumbnail: null },
  };
}

function userRow(
  id: string,
  opts: {
    site_roles?: [Row, SiteRole][];
    work_roles?: [string, WorkRole][];
    system_role?: SystemRole;
    disabled?: boolean;
    pending?: boolean;
    ready_for_approval?: boolean;
  } = {},
) {
  return {
    id,
    email: `${id}@scms.test`,
    display_name: id,
    system_role: opts.system_role ?? SystemRole.USER,
    disabled: opts.disabled ?? false,
    pending: opts.pending ?? false,
    ready_for_approval: opts.ready_for_approval ?? false,
    site_roles: (opts.site_roles ?? []).map(([site, role]) => ({
      id: `sr-${id}-${site.id}`,
      user_id: id,
      site_id: site.id,
      role,
      site,
    })),
    work_roles: (opts.work_roles ?? []).map(([workId, role]) => ({
      id: `wr-${id}-${workId}`,
      user_id: id,
      work_id: workId,
      role,
    })),
    linkedAccounts: [],
    roles: [],
  };
}

const submissionToken = (submissionId: string) =>
  createPreviewToken(submissionId, PREVIEW_ISSUER, PREVIEW_SECRET);
const workVersionToken = (workVersionId: string) =>
  createWorkVersionPreviewToken(workVersionId, PREVIEW_ISSUER, PREVIEW_SECRET);

type Caller = { token?: string; user?: string };

/** The site context the route gets from the real wrappers, then the loader's answer. */
async function thumbnail(caller: Caller = {}, workId = WORK, siteName = SITE.name) {
  const query = caller.token ? `?preview=${encodeURIComponent(caller.token)}` : '';
  const ctx = await withInsecureSiteContext(
    argsFor('GET', `/v1/sites/${siteName}/works/${workId}/thumbnail${query}`, {
      params: { siteName, workIdOrSlug: workId },
      authorization: caller.user
        ? `Bearer ${userToken(db.users.get(caller.user) as any)}`
        : undefined,
    }),
  );
  return { ctx, run: () => loadSiteWorkThumbnail(ctx, workId) };
}

async function expectThumbnail(caller: Caller, body: string) {
  const { run } = await thumbnail(caller);
  expect(await run()).toBe(body);
}

async function expectNotFound(caller: Caller) {
  const { run } = await thumbnail(caller);
  const err = await caught(run);
  expect(err, 'the loader must answer 404, not serve the unpublished thumbnail').toBeInstanceOf(
    Response,
  );
  expect((err as Response).status).toBe(404);
}

beforeEach(() => {
  db.config = testConfig({ api: { handshakeRouteGuard: 'enforce' } });
  db.users.clear();
  db.sites.clear();
  db.published.clear();
  db.latest.clear();
  addSite(SITE);
  addSite(OTHER_SITE);
  // The work has an unpublished version on the site, in submission sub-1
  db.latest.set(`${SITE.name}/${WORK}`, thumbnailRow('sv-latest', 'sub-1', WORK));
  db.users.set('stranger', userRow('stranger'));
  db.users.set('staff', userRow('staff', { site_roles: [[SITE, SiteRole.MEMBER]] }));
  db.users.set(
    'staff-elsewhere',
    userRow('staff-elsewhere', { site_roles: [[OTHER_SITE, SiteRole.ADMIN]] }),
  );
  db.users.set('submitter', userRow('submitter', { site_roles: [[SITE, SiteRole.SUBMITTER]] }));
  db.users.set('admin', userRow('admin', { system_role: SystemRole.ADMIN }));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a published work: unchanged', () => {
  beforeEach(() => {
    db.published.set(`${SITE.id}/${WORK}`, thumbnailRow('sv-published', 'sub-1', WORK));
  });

  test('anonymous gets the published thumbnail', async () => {
    await expectThumbnail({}, 'THUMB:key-sv-published');
  });

  test('a signed-in stranger and the holder of an unrelated preview token get the published thumbnail', async () => {
    await expectThumbnail({ user: 'stranger' }, 'THUMB:key-sv-published');
    await expectThumbnail({ token: submissionToken('sub-unrelated') }, 'THUMB:key-sv-published');
  });
});

describe('a work with no published version', () => {
  test('anonymous: 404 (unchanged)', async () => {
    await expectNotFound({});
  });

  test('the holder of a preview token for an unrelated submission gets 404, not the unpublished thumbnail', async () => {
    await expectNotFound({ token: submissionToken('sub-unrelated') });
  });

  test('a signed-in user who may not read the work or the site’s submissions gets 404', async () => {
    await expectNotFound({ user: 'stranger' });
  });

  test('a submitter on the site (no site:submissions:read) gets 404', async () => {
    await expectNotFound({ user: 'submitter' });
  });

  test('staff of another site get 404', async () => {
    await expectNotFound({ user: 'staff-elsewhere' });
  });

  test('a work-version token for another version gets 404', async () => {
    await expectNotFound({ token: workVersionToken('wv-something-else') });
  });

  test('a preview token for the latest version’s submission gets the unpublished thumbnail (a magic-link preview page)', async () => {
    await expectThumbnail({ token: submissionToken('sub-1') }, 'THUMB:key-sv-latest');
  });

  test('the work-version token for the latest version gets the unpublished thumbnail', async () => {
    await expectThumbnail({ token: workVersionToken('wv-sv-latest') }, 'THUMB:key-sv-latest');
  });

  test.each([WorkRole.OWNER, WorkRole.CONTRIBUTOR, WorkRole.VIEWER])(
    'a user with a %s role on the work gets the unpublished thumbnail',
    async (role) => {
      db.users.set('author', userRow('author', { work_roles: [[WORK, role]] }));
      await expectThumbnail({ user: 'author' }, 'THUMB:key-sv-latest');
    },
  );

  test('a role on another work is not read on this one', async () => {
    db.users.set('author', userRow('author', { work_roles: [['work-other', WorkRole.OWNER]] }));
    await expectNotFound({ user: 'author' });
  });

  test('site staff (site:submissions:read on the site) get the unpublished thumbnail', async () => {
    await expectThumbnail({ user: 'staff' }, 'THUMB:key-sv-latest');
  });

  test('a system admin gets the unpublished thumbnail', async () => {
    await expectThumbnail({ user: 'admin' }, 'THUMB:key-sv-latest');
  });

  // a session minted while the account was active stops elevating once the account is
  // inactive, however strong its roles — the caller gets what anonymous gets
  test.each([
    ['disabled', { disabled: true }],
    ['pending', { pending: true }],
    ['ready for approval', { ready_for_approval: true }],
    ['pending and ready for approval', { pending: true, ready_for_approval: true }],
  ])(
    'a work owner whose account is %s gets 404, not the unpublished thumbnail',
    async (_name, flags) => {
      db.users.set(
        'inactive-author',
        userRow('inactive-author', { work_roles: [[WORK, WorkRole.OWNER]], ...flags }),
      );
      await expectNotFound({ user: 'inactive-author' });
    },
  );

  test.each([
    ['disabled', { disabled: true }],
    ['pending', { pending: true }],
    ['ready for approval', { ready_for_approval: true }],
  ])(
    'site staff whose account is %s gets 404, not the unpublished thumbnail',
    async (_name, flags) => {
      db.users.set(
        'inactive-staff',
        userRow('inactive-staff', { site_roles: [[SITE, SiteRole.MEMBER]], ...flags }),
      );
      await expectNotFound({ user: 'inactive-staff' });
    },
  );

  test('an active work owner still gets the unpublished thumbnail (control)', async () => {
    db.users.set(
      'active-author',
      userRow('active-author', { work_roles: [[WORK, WorkRole.OWNER]] }),
    );
    await expectThumbnail({ user: 'active-author' }, 'THUMB:key-sv-latest');
  });
});
