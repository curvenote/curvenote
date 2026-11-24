/* eslint-disable import/no-extraneous-dependencies */
/**
 * `GET /v1/previews/:id` (the previews loader) opens a submission
 * version only for a preview token minted for that version's submission, or for a signed-in user
 * who can read the site's submissions. A preview token for another submission opens nothing,
 * with or without a signed-in user.
 *
 * Every context comes from the real `withContext`: the preview token is minted with the repo's own
 * `createPreviewToken` / `createWorkVersionPreviewToken` and travels in `?preview=` exactly as the
 * theme apps send it; the signed-in user arrives as a real session token (the CLI) or a session
 * cookie (the browser). Nothing sets `$previewClaims` or `$verifiedPreviewToken` by hand. Only the
 * config, the session store, the database and the DTO formatting below the access check are faked.
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import { SiteRole, SystemRole } from '@curvenote/scms-db';
import { argsFor, caught, testConfig, userToken } from '../../src/testing/index.js';

type Row = Record<string, any>;

const db = vi.hoisted(() => ({
  config: undefined as any,
  users: new Map<string, Record<string, any>>(),
  versions: new Map<string, Record<string, any>>(),
}));

const workVersionPreview = vi.hoisted(() => vi.fn());

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => db.config),
}));
vi.mock('../../src/modules/auth/auth.server.js', () => ({
  authenticatorFactory: vi.fn(async () => ({})),
}));
// A browser session: the Cookie header `session=<userId>` is a signed-in session for that user
vi.mock('../../src/session.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  sessionStorageFactory: vi.fn(async () => ({
    getSession: vi.fn(async (cookie?: string | null) => {
      const userId = cookie?.match(/session=([^;]+)/)?.[1];
      return { get: (key: string) => (key === 'user' && userId ? { userId } : undefined) };
    }),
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
    submissionVersion: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => db.versions.get(where.id) ?? null),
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
// Below the access check: the DTO formatting and the work-version branch's own loader
vi.mock('../../src/backend/loaders/sites/submissions/published/get.server.js', () => ({
  formatSiteWorkDTO: vi.fn(() => ({ title: 'site work' })),
}));
vi.mock('../../src/backend/work-version-subject.server.js', () => ({
  fetchWorkVersionSubjects: vi.fn(async () => new Map()),
}));
vi.mock('../../src/backend/loaders/previews/get.work-version.server.js', () => ({
  default: workVersionPreview,
}));

import { withContext } from '../../src/backend/context.server.js';
import getPreview from '../../src/backend/loaders/previews/get.server.js';
import {
  createPreviewToken,
  createWorkVersionPreviewToken,
  SUBMISSION_PREVIEW_AUDIENCE,
  SUBMISSION_PREVIEW_SCOPE,
  WORK_VERSION_PREVIEW_AUDIENCE,
  WORK_VERSION_PREVIEW_SCOPE,
} from '../../src/backend/sign.previews.server.js';

const config = testConfig({ api: { handshakeRouteGuard: 'enforce' } });
const PREVIEW_ISSUER: string = config.api.previewIssuer;
const PREVIEW_SECRET: string = config.api.previewSigningSecret;

const SITE = { id: 'site-1', name: 'test-site' };
const OTHER_SITE = { id: 'site-2', name: 'other-site' };

/** A submission version as the preview select returns it (only what the loader reads). */
function addVersion(id: string, submissionId: string, site: Row) {
  db.versions.set(id, {
    id,
    date_created: '2026-11-13T00:00:00.000Z',
    status: 'PENDING',
    submitted_by: { id: 'author', display_name: 'An Author' },
    work_version: { id: `wv-of-${id}`, work_id: `work-of-${id}` },
    submission: {
      id: submissionId,
      kind: { id: 'kind-1', name: 'Article', content: {}, default: true },
      collection: { id: 'col-1', name: 'c', slug: 'c', workflow: 'w', content: {}, open: true },
      site: { ...SITE, ...site, submissionKinds: [], collections: [], domains: [], metadata: {} },
    },
  });
}

function userRow(id: string, siteRoles: [Row, SiteRole][] = []) {
  return {
    id,
    email: `${id}@scms.test`,
    display_name: id,
    system_role: SystemRole.USER,
    session_version: 0,
    disabled: false,
    pending: false,
    ready_for_approval: false,
    site_roles: siteRoles.map(([site, role]) => ({
      id: `sr-${id}-${site.id}`,
      user_id: id,
      site_id: site.id,
      role,
      site,
    })),
    work_roles: [],
    linkedAccounts: [],
    roles: [],
  };
}

const submissionToken = (submissionId: string) =>
  createPreviewToken(submissionId, PREVIEW_ISSUER, PREVIEW_SECRET);
const workVersionToken = (workVersionId: string) =>
  createWorkVersionPreviewToken(workVersionId, PREVIEW_ISSUER, PREVIEW_SECRET);

type Caller = { token?: string; cookieUser?: string; bearerUser?: string };

/** The context `GET /v1/previews/:id` gets from the real `withContext`, then the loader's answer. */
async function preview(id: string, caller: Caller = {}) {
  const query = caller.token ? `?preview=${encodeURIComponent(caller.token)}` : '';
  const ctx = await withContext(
    argsFor('GET', `/v1/previews/${id}${query}`, {
      params: { id },
      cookie: caller.cookieUser ? `session=${caller.cookieUser}` : undefined,
      authorization: caller.bearerUser
        ? `Bearer ${userToken(db.users.get(caller.bearerUser) as any)}`
        : undefined,
    }),
  );
  return { ctx, run: () => getPreview(ctx, id) };
}

async function expectRefused(id: string, caller: Caller, status = 401) {
  const { run } = await preview(id, caller);
  const err = await caught(run);
  expect(err, 'the loader must refuse, not return a preview').toBeInstanceOf(Response);
  expect((err as Response).status).toBe(status);
}

async function expectSubmissionPreview(id: string, caller: Caller, submissionId: string) {
  const { run } = await preview(id, caller);
  const dto = (await run()) as Row;
  expect(dto).toMatchObject({ id, submission_id: submissionId, site_name: expect.any(String) });
}

beforeEach(() => {
  db.config = testConfig({ api: { handshakeRouteGuard: 'enforce' } });
  db.users.clear();
  db.versions.clear();
  // Two submissions on the same site, one on another site
  addVersion('sv-a', 'sub-a', SITE);
  addVersion('sv-b', 'sub-b', SITE);
  addVersion('sv-c', 'sub-c', OTHER_SITE);
  db.users.set('staff', userRow('staff', [[SITE, SiteRole.MEMBER]]));
  db.users.set('staff-elsewhere', userRow('staff-elsewhere', [[OTHER_SITE, SiteRole.MEMBER]]));
  db.users.set('reader', userRow('reader'));
  workVersionPreview.mockReset();
  workVersionPreview.mockImplementation(async (_ctx: unknown, id: string) => ({
    id,
    kind: 'work-version-preview',
  }));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the preview tokens these tests use are the ones the repo mints', () => {
  test('a submission preview token: aud scms-preview, scope submission, scopeId the submission', () => {
    const claims = jwt.verify(submissionToken('sub-a'), PREVIEW_SECRET) as Row;
    expect(claims).toMatchObject({
      iss: PREVIEW_ISSUER,
      aud: SUBMISSION_PREVIEW_AUDIENCE,
      scope: SUBMISSION_PREVIEW_SCOPE,
      scopeId: 'sub-a',
    });
  });

  test('a work-version preview token: aud scms-work-preview, scope work_version, scopeId the work version', () => {
    const claims = jwt.verify(workVersionToken('wv-1'), PREVIEW_SECRET) as Row;
    expect(claims).toMatchObject({
      iss: PREVIEW_ISSUER,
      aud: WORK_VERSION_PREVIEW_AUDIENCE,
      scope: WORK_VERSION_PREVIEW_SCOPE,
      scopeId: 'wv-1',
    });
  });

  test('withContext verifies a ?preview= token into the preview claims', async () => {
    const { ctx } = await preview('sv-a', { token: submissionToken('sub-a') });
    expect(ctx.authorized.preview).toBe(true);
    expect(ctx.claims.preview).toMatchObject({ scope: 'submission', scopeId: 'sub-a' });
    expect(ctx.user).toBeUndefined();
  });
});

describe('GET /v1/previews/:submissionVersionId: anonymous (theme apps, magic links)', () => {
  test('a token for this version’s submission: the preview (magic link / ?preview= still works)', async () => {
    await expectSubmissionPreview('sv-a', { token: submissionToken('sub-a') }, 'sub-a');
  });

  test('anonymous preview token for a different submission is refused (401)', async () => {
    await expectRefused('sv-b', { token: submissionToken('sub-a') });
  });

  test('anonymous preview token for a submission on another site is refused (401)', async () => {
    await expectRefused('sv-c', { token: submissionToken('sub-a') });
  });

  test('anonymous preview token whose scopeId is the version id (not its submission) is refused (401)', async () => {
    await expectRefused('sv-b', { token: submissionToken('sv-b') });
  });

  test('no token: 401', async () => {
    await expectRefused('sv-a', {});
  });

  test('a token that does not verify (wrong secret): 401', async () => {
    const forged = createPreviewToken('sub-a', PREVIEW_ISSUER, 'not-the-preview-secret');
    await expectRefused('sv-a', { token: forged });
  });

  test('a token from another issuer: 401', async () => {
    const foreign = createPreviewToken('sub-a', 'https://elsewhere.test', PREVIEW_SECRET);
    await expectRefused('sv-a', { token: foreign });
  });
});

describe('GET /v1/previews/:submissionVersionId: signed in', () => {
  test('site staff with site:submissions:read, no token: the preview (browser cookie)', async () => {
    await expectSubmissionPreview('sv-b', { cookieUser: 'staff' }, 'sub-b');
  });

  test('site staff with site:submissions:read, no token: the preview (CLI session token)', async () => {
    await expectSubmissionPreview('sv-b', { bearerUser: 'staff' }, 'sub-b');
  });

  test('site staff with site:submissions:read, carrying a token for another submission: the preview (the scope is enough)', async () => {
    await expectSubmissionPreview(
      'sv-b',
      { cookieUser: 'staff', token: submissionToken('sub-a') },
      'sub-b',
    );
  });

  test('signed in without the scope, token for another submission: 401', async () => {
    await expectRefused('sv-b', { cookieUser: 'reader', token: submissionToken('sub-a') });
  });

  test('signed in without the scope, matching token: the preview', async () => {
    await expectSubmissionPreview(
      'sv-b',
      { cookieUser: 'reader', token: submissionToken('sub-b') },
      'sub-b',
    );
  });

  test('signed in without the scope, no token: 401', async () => {
    await expectRefused('sv-b', { cookieUser: 'reader' });
  });

  test('signed in with site:submissions:read on another site, token for a different submission: 401', async () => {
    await expectRefused('sv-b', { cookieUser: 'staff-elsewhere', token: submissionToken('sub-c') });
  });

  test('signed in with site:submissions:read on another site, no token: 401', async () => {
    await expectRefused('sv-b', { cookieUser: 'staff-elsewhere' });
  });
});

describe('GET /v1/previews/:id: work-version tokens and submission tokens do not cross over', () => {
  test('a work-version token on its own work version: the work preview (branch unchanged)', async () => {
    const { run } = await preview('wv-1', { token: workVersionToken('wv-1') });
    expect(await run()).toEqual({ id: 'wv-1', kind: 'work-version-preview' });
    expect(workVersionPreview).toHaveBeenCalledOnce();
  });

  test('a work-version token for another work version: 401', async () => {
    await expectRefused('wv-2', { token: workVersionToken('wv-1') });
    expect(workVersionPreview).not.toHaveBeenCalled();
  });

  test('a work-version token on a submission preview is refused (anonymous), even for that version’s own work version', async () => {
    await expectRefused('sv-a', { token: workVersionToken('wv-of-sv-a') });
    expect(workVersionPreview).not.toHaveBeenCalled();
  });

  test('a work-version token on a submission preview, signed in without the scope: 401', async () => {
    await expectRefused('sv-a', { cookieUser: 'reader', token: workVersionToken('wv-of-sv-a') });
  });

  test('a submission token on a work-version preview is refused (no work preview)', async () => {
    const { run } = await preview('wv-of-sv-a', { token: submissionToken('sub-a') });
    const err = await caught(run);
    expect(err).toBeInstanceOf(Response);
    expect([401, 404]).toContain((err as Response).status);
    expect(workVersionPreview).not.toHaveBeenCalled();
  });

  test('a submission token on a work-version preview, anonymous: no work preview even when the path is the token’s scopeId', async () => {
    // scopeId is a submission id; used as the path it names no submission version and no work
    // version may be served for a submission token
    const { run } = await preview('sub-a', { token: submissionToken('sub-a') });
    const err = await caught(run);
    expect(err).toBeInstanceOf(Response);
    expect([401, 404]).toContain((err as Response).status);
    expect(workVersionPreview).not.toHaveBeenCalled();
  });
});
