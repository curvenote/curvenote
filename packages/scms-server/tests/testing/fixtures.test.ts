/* eslint-disable import/no-extraneous-dependencies */
/**
 * The shared test fixtures (`@curvenote/scms-server/testing`). Users by role go through
 * the real scope helpers, and tokens through the real verifier, so a fixture that drifts from what
 * the SCMS loads or mints fails here first.
 */
import { describe, test, expect } from 'vitest';
import jwt from 'jsonwebtoken';
import { SiteRole, SystemRole, WorkRole } from '@curvenote/scms-db';
import { app, site, system, work } from '@curvenote/scms-core/server';
import {
  FIXTURE_SITES,
  FIXTURE_WORKS,
  PERSONAS,
  TEST_IDS,
  TEST_SECRETS,
  fakePrisma,
  legacy,
  makeUser,
  routeCtx,
  testConfig,
  users,
} from '../../src/testing/index.js';
import { verifyHandshakeToken } from '../../src/backend/sign.handshake.server.js';
import { ADMIN_SYSTEM_SCOPES } from '../../src/backend/adminScopes.js';
import {
  getUserScopesSet,
  userHasScope,
  userHasSiteScope,
  userHasWorkScope,
} from '../../src/backend/scopes.helpers.server.js';
import { DEFAULT_SYSTEM_ROLE_SCOPES } from '../../src/backend/roles.server.js';

describe('makeUser', () => {
  test('makeUser returns a fresh object every call', () => {
    const first = makeUser({ id: 'u' });
    first.site_roles.push({
      id: 'x',
      site_id: 'site-x',
      user_id: 'u',
      role: SiteRole.ADMIN,
      date_created: '',
      date_modified: '',
      site: { id: 'site-x', name: 'x', title: 'x' },
    });
    const second = makeUser({ id: 'u' });
    expect(second.site_roles).toEqual([]);
    expect(second).not.toBe(first);
    expect(users.user()).not.toBe(users.user());
  });

  test('defaults: a USER with the code-default system scopes and no roles', () => {
    const user = makeUser();
    expect(user.id).toMatch(/^user-\d+$/);
    expect(user.email).toBe(`${user.id}@example.test`);
    expect(user.system_role).toBe(SystemRole.USER);
    expect(user.system_scopes).toEqual(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.USER]);
    expect(user.site_roles).toEqual([]);
    expect(user.work_roles).toEqual([]);
    expect(user.roles).toEqual([]);
    expect(user.linkedAccounts).toEqual([]);
    expect(user.disabled).toBe(false);
    expect(user.pending).toBe(false);
    expect(user.ready_for_approval).toBe(false);
    expect(makeUser().id).not.toBe(user.id);
  });

  test('system_scopes: null drops the key, so the code default applies', () => {
    const user = makeUser({ system_scopes: null });
    expect('system_scopes' in user).toBe(false);
    expect(userHasScope(user, app.works.feature)).toBe(true);
  });

  test('site roles carry site_id and the site as getUserById loads it; custom roles become roles', () => {
    const user = makeUser({
      site_roles: [{ site: FIXTURE_SITES.science, role: SiteRole.MEMBER }],
      custom_roles: [{ name: 'r', scopes: ['a:b'] }],
    });
    expect(user.site_roles[0]).toMatchObject({
      site_id: FIXTURE_SITES.science.id,
      role: SiteRole.MEMBER,
      site: { id: FIXTURE_SITES.science.id, name: FIXTURE_SITES.science.name },
    });
    expect(user.roles[0].role).toMatchObject({ name: 'r', scopes: ['a:b'] });
  });
});

describe('users', () => {
  test('users.siteAdmin(science) holds site:update on science and not on other', () => {
    const admin = users.siteAdmin(FIXTURE_SITES.science);
    expect(userHasSiteScope(admin, site.update, FIXTURE_SITES.science.id)).toBe(true);
    expect(userHasSiteScope(admin, site.update, FIXTURE_SITES.other.id)).toBe(false);
  });

  test('users.workViewer holds work:read and not work:update on its work', () => {
    const viewer = users.workViewer(FIXTURE_WORKS.mine);
    expect(userHasWorkScope(viewer, work.id.read, FIXTURE_WORKS.mine.id)).toBe(true);
    expect(userHasWorkScope(viewer, work.id.update, FIXTURE_WORKS.mine.id)).toBe(false);
    expect(userHasWorkScope(viewer, work.id.read, FIXTURE_WORKS.other.id)).toBe(false);
  });

  test('users.systemAdmin and users.serviceAccount pass userHasScope for any scope today', () => {
    for (const user of [users.systemAdmin(), users.serviceAccount()]) {
      expect(userHasScope(user, 'anything:at:all')).toBe(true);
      expect(userHasSiteScope(user, site.update, FIXTURE_SITES.other.id)).toBe(true);
      expect(userHasWorkScope(user, work.id.update, FIXTURE_WORKS.other.id)).toBe(true);
    }
    expect(users.systemAdmin().system_role).toBe(SystemRole.ADMIN);
    expect(users.serviceAccount()).toMatchObject({
      id: TEST_IDS.serviceAccount,
      system_role: SystemRole.SYSTEM_SERVICE,
      system_scopes: [system.admin],
    });
  });

  test('users.platformAdmin holds app:platform:admin through a custom role, not through the system role', () => {
    const user = users.platformAdmin();
    expect(user.system_role).toBe(SystemRole.USER);
    expect(user.system_scopes).not.toContain(app.platform.admin);
    expect(user.roles.map((r) => r.role.name)).toEqual(['platform-admin']);
    expect(userHasScope(user, app.platform.admin)).toBe(true);
    expect(userHasScope(user, system.admin)).toBe(false);
  });

  test("users.systemAdminWithout('system:admin') fails userHasScope(system:admin)", () => {
    const user = users.systemAdminWithout(system.admin);
    expect(user.system_role).toBe(SystemRole.ADMIN);
    expect(userHasScope(user, system.admin)).toBe(false);
  });

  test('users.explicitAdmin is an ADMIN holding exactly ADMIN_SYSTEM_SCOPES', () => {
    const user = users.explicitAdmin();
    expect(user.system_role).toBe(SystemRole.ADMIN);
    expect(user.system_scopes).toEqual([...ADMIN_SYSTEM_SCOPES]);
    expect(userHasScope(user, system.admin)).toBe(true);
  });

  test('users.systemAdminWithout(scope) starts from ADMIN_SYSTEM_SCOPES', () => {
    const user = users.systemAdminWithout(system.jobs.read);
    expect(user.system_scopes).toEqual(ADMIN_SYSTEM_SCOPES.filter((s) => s !== system.jobs.read));
  });

  test('site and work role helpers default to the science site and my work', () => {
    expect(users.siteMember().site_roles[0]).toMatchObject({
      site_id: FIXTURE_SITES.science.id,
      role: SiteRole.MEMBER,
    });
    expect(users.siteSubmitter().site_roles[0].role).toBe(SiteRole.SUBMITTER);
    expect(users.workOwner().work_roles[0]).toMatchObject({
      work_id: FIXTURE_WORKS.mine.id,
      role: WorkRole.OWNER,
    });
    expect(users.workContributor().work_roles[0].role).toBe(WorkRole.CONTRIBUTOR);
    expect(users.pending().pending).toBe(true);
    expect(users.disabled().disabled).toBe(true);
    expect(users.readyForApproval().ready_for_approval).toBe(true);
    expect(userHasScope(users.customRole(['x:y']), 'x:y')).toBe(true);
  });

  test('PERSONAS lists anonymous, pending, disabled, user, each site role, each work role, platform admin, system admin, service account', () => {
    expect(PERSONAS.map((p) => p.name)).toEqual([
      'anonymous',
      'pending',
      'disabled',
      'user',
      'site-admin',
      'site-member',
      'site-submitter',
      'work-owner',
      'work-contributor',
      'work-viewer',
      'platform-admin',
      'system-admin',
      'service-account',
    ]);
    expect(PERSONAS[0].make()).toBeUndefined();
    for (const persona of PERSONAS.slice(1)) expect(persona.make(), persona.name).toBeDefined();
  });
});

describe('legacy tokens', () => {
  test('legacy.jobToken verifies with verifyHandshakeToken under TEST_SECRETS', () => {
    const claims = verifyHandshakeToken(
      legacy.jobToken('job-1', 'CONVERTER_TASK'),
      TEST_SECRETS.handshakeIssuer,
      TEST_SECRETS.handshakeSecret,
    );
    expect(claims).toMatchObject({ aud: 'CONVERTER_TASK', jobId: 'job-1' });
  });

  test('legacy.cronToken carries endpoint_scope and no aud', () => {
    const claims = verifyHandshakeToken(
      legacy.cronToken('cron:tick'),
      TEST_SECRETS.handshakeIssuer,
      TEST_SECRETS.handshakeSecret,
    );
    expect(claims.endpoint_scope).toBe('cron:tick');
    expect(claims).not.toHaveProperty('aud');
    expect(claims).not.toHaveProperty('jobId');
  });

  test('legacy.craftedToken signs the given claims, and undefined drops a default', () => {
    const decoded = jwt.decode(legacy.craftedToken({ jobId: 'j', exp: undefined })) as Record<
      string,
      unknown
    >;
    expect(decoded).toMatchObject({ iss: TEST_SECRETS.handshakeIssuer, jobId: 'j' });
    expect(decoded).not.toHaveProperty('exp');
  });
});

describe('testConfig', () => {
  test('uses the test secrets, enforces the handshake route guard and names the service account', () => {
    const config = testConfig();
    expect(config.api.handshakeIssuer).toBe(TEST_SECRETS.handshakeIssuer);
    expect(config.api.handshakeSigningSecret).toBe(TEST_SECRETS.handshakeSecret);
    expect(config.api.handshakeRouteGuard).toBe('enforce');
    expect(config.api.submissionsServiceAccount).toEqual({ id: TEST_IDS.serviceAccount });
  });

  test('overrides merge deeply, and an explicit undefined unsets a key', () => {
    const config = testConfig({ api: { handshakeRouteGuard: 'log' } });
    expect(config.api.handshakeRouteGuard).toBe('log');
    expect(config.api.handshakeIssuer).toBe(TEST_SECRETS.handshakeIssuer);
    expect(testConfig({ api: { handshakeRouteGuard: undefined } }).api).not.toHaveProperty(
      'handshakeRouteGuard',
    );
  });
});

describe('routeCtx', () => {
  test('routeCtx({ handshake }) sets authorized.handshake and claims.handshake, and no user unless given', () => {
    const ctx = routeCtx({ handshake: { jobId: 'job-1', jobType: 'CONVERTER_TASK' } });
    expect(ctx.authorized).toEqual({
      user: false,
      preview: false,
      curvenote: false,
      handshake: true,
      job: false,
    });
    expect(ctx.claims.handshake).toMatchObject({ jobId: 'job-1', audience: 'CONVERTER_TASK' });
    expect(ctx.claims.handshake?.expiry).toBeGreaterThan(Date.now() / 1000);
    expect(ctx.$handshakeClaims).toEqual(ctx.claims.handshake);
    expect(ctx.user).toBeUndefined();
    expect(ctx.scopes).toEqual([]);

    const withUser = routeCtx({
      user: users.serviceAccount(),
      handshake: { jobId: 'job-1', jobType: 'CONVERTER_TASK' },
    });
    expect(withUser.user?.id).toBe(TEST_IDS.serviceAccount);
    expect(withUser.authorized.user).toBe(true);
  });

  test('routeCtx({ user }) computes scopes with getUserScopesSet', () => {
    const user = users.siteAdmin();
    const ctx = routeCtx({ user });
    expect(ctx.scopes).toEqual([...getUserScopesSet(user)]);
    expect(ctx.authorized).toEqual({
      user: true,
      preview: false,
      curvenote: false,
      handshake: false,
      job: false,
    });
    expect(ctx.claims.handshake).toBeUndefined();
    expect(ctx.claims.job).toBeUndefined();
    expect(ctx.$jobPrincipal).toBeUndefined();
  });

  test('routeCtx({ job }) sets authorized.job, $jobPrincipal and claims.job, and no user', () => {
    const ctx = routeCtx({ job: { jobId: 'job-1', jobType: 'CONVERTER_TASK' } });
    expect(ctx.authorized).toEqual({
      user: false,
      preview: false,
      curvenote: false,
      handshake: false,
      job: true,
    });
    expect(ctx.user).toBeUndefined();
    expect(ctx.scopes).toEqual([]);
    expect(ctx.$jobPrincipal).toMatchObject({
      kind: 'job',
      jobId: 'job-1',
      jobType: 'CONVERTER_TASK',
      grants: [{ scope: 'job:update', resource: { kind: 'job', id: 'job-1' }, via: 'token' }],
    });
    expect(ctx.claims.job?.act).toMatchObject({ sub: 'job:job-1', job_type: 'CONVERTER_TASK' });
    expect(ctx.$jobTokenClaims).toBe(ctx.claims.job);

    const uploads = routeCtx({
      job: {
        jobId: 'job-1',
        jobType: 'CONVERTER_TASK',
        details: [{ type: 'upload', cdn: 'cdn-1', key_prefix: 'abc/', actions: ['stage'] }],
      },
    });
    expect(uploads.$jobPrincipal?.grants).toEqual([
      {
        scope: 'machine:uploads:stage',
        resource: { kind: 'upload', cdn: 'cdn-1', keyPrefix: 'abc/' },
        via: 'token',
      },
    ]);
  });

  test('routeCtx builds URLs on the test origin and uses the test config', () => {
    const ctx = routeCtx({ curvenote: true, config: { api: { handshakeRouteGuard: 'off' } } });
    expect(ctx.authorized.curvenote).toBe(true);
    expect(ctx.$config.api.handshakeRouteGuard).toBe('off');
    expect(ctx.asApiUrl('/jobs')).toBe(`${TEST_IDS.origin}/v1/jobs`);
    expect(ctx.asBaseUrl('/app')).toBe(`${TEST_IDS.origin}/app`);
    expect(ctx.request.url.startsWith(TEST_IDS.origin)).toBe(true);
  });
});

describe('fakePrisma', () => {
  test('finds users and jobs by id, without system_scopes, and has no SystemRoleScope rows', async () => {
    const user = users.siteAdmin();
    const prisma = fakePrisma({ users: [user], jobs: [{ id: 'job-1' }] });
    const found = await prisma.user.findUnique({ where: { id: user.id } });
    expect(found?.id).toBe(user.id);
    expect(found).not.toHaveProperty('system_scopes');
    expect(await prisma.user.findUnique({ where: { id: 'nobody' } })).toBeNull();
    expect(await prisma.job.findUnique({ where: { id: 'job-1' } })).toMatchObject({ id: 'job-1' });
    expect(await prisma.job.findUnique({ where: { id: 'job-2' } })).toBeNull();
    expect(
      await prisma.systemRoleScope.findUnique({ where: { role: SystemRole.USER } }),
    ).toBeNull();
  });
});
