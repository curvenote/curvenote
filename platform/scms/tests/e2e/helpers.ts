// eslint-disable-next-line import/no-extraneous-dependencies
import { expect } from 'vitest';
import jwt from 'jsonwebtoken';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import type { SiteRole } from '@curvenote/scms-db';
import { JobStatus, SystemRole, getLowLevelPrismaClient } from '@curvenote/scms-db';
import { createSessionToken, createUserToken } from '@curvenote/scms-server';
import { KnownJobTypes } from '@curvenote/scms-core';
import { loadValidatedConfig } from '@app-config/config';
import type { UserDBO } from '@curvenote/scms-server';
import type { AdminRoleScopeStore } from '../matrix/adminScopesWithout';

// Initialize Prisma with test database configuration using scms-db
// getLowLevelPrismaClient uses a singleton pattern, so we resolve it once
const prisma = await getLowLevelPrismaClient();

// Log database connection on initialization
console.log('Initializing Prisma with database URL:', process.env.DATABASE_URL);

const PORT = 3032;

/** Load the app config as the dev server does (vite.config.mts): the schema lives at the workspace root. */
export function loadTestConfig(environmentOverride?: string) {
  return loadValidatedConfig(
    { environmentOverride },
    { directory: fileURLToPath(new URL('../../../../', import.meta.url)) },
  );
}

/**
 * The test config's issuers and signing secrets (.app-config.test.yml and
 * .app-config.secrets.test.yml), so the tokens the suites make verify on the test server.
 */
export const testSigning = await (async () => {
  const { api } = (await loadTestConfig()).fullConfig as any;
  return {
    handshakeIssuer: api.handshakeIssuer as string,
    handshakeSecret: api.handshakeSigningSecret as string,
    previewIssuer: api.previewIssuer as string,
    previewSecret: api.previewSigningSecret as string,
    jwtSecret: api.jwtSigningSecret as string,
  };
})();

// Track test users for cleanup
const testUserIds: string[] = [];

interface TestUser {
  id: string;
  email: string;
  email_verified: boolean;
  display_name: string;
}

export const users: Record<string, TestUser> = {
  support: {
    id: 'mVkwApbQbKQ0ClO9A8ixYOP74JV2',
    email: 'support@curvenote.com',
    email_verified: true,
    display_name: 'Curvenote Support',
  },
  steve: {
    id: '17WdmI3lFHfXjIiWY56FSbxYRkS2',
    email: 'steve@curvenote.com',
    email_verified: true,
    display_name: 'Steve (STAGING)',
  },
};

export async function apiFetch(url: string, init?: RequestInit) {
  return fetch(`http://localhost:${PORT}/v1/${url}`, init);
}

export async function expectSuccess(url: string, init?: RequestInit) {
  const res = await fetch(`http://localhost:${PORT}/v1/${url}`, init);
  if (res.status > 299) console.log(res.status, res.statusText);
  expect(res.status).toEqual(200);
  return res;
}

export async function expectStatus(status: number, url: string, init?: RequestInit) {
  const res = await fetch(`http://localhost:${PORT}/v1/${url}`, init);
  expect(res.status).toEqual(status);
  return res;
}

const tokenCache: Record<string, string> = {};

export async function getToken(user: TestUser) {
  if (tokenCache[user.id]) return tokenCache[user.id];
  try {
    const { id, email, email_verified, display_name } = user;
    const token = signCurvenoteToken(
      { id, email, email_verified, display_name },
      testSigning.jwtSecret,
    );
    tokenCache[user.id] = token;
    return token;
  } catch (error) {
    console.log(error);
  }
}

export interface TokenOptions {
  user_id: string;
  name: string;
  picture: string;
  email: string;
  email_verified: boolean;
}

function signCurvenoteToken(
  user: {
    id: string;
    email: string;
    email_verified: boolean;
    display_name: string;
  },
  signingKey: string,
) {
  const expiresIn = 60 * 60 * 1000;
  const audience = 'https://api.curvenote.example/';
  const issuer = 'https://api.curvenote.example/tokens/session';

  const options: jwt.SignOptions = {
    expiresIn: expiresIn ?? 0,
    audience,
    issuer,
    subject: user.id,
  };

  const jwtToken = jwt.sign(
    {
      user_id: user.id,
      email: user.email,
      email_verified: user.email_verified,
      name: user.display_name,
      ignoreExpiration: false,
    },
    signingKey,
    options,
  );
  return jwtToken;
}

/** A private site's token as its theme would sign it, with the test config's shared key and subject. */
export async function getPrivateSiteToken(siteName: string) {
  const { api } = (await loadTestConfig('test')).fullConfig as {
    api: { propertyPublicKey: string; privateSiteClaimSubject: string };
  };
  const key = api.propertyPublicKey;
  const expiry = Date.now() / 1000 + 60 * 30;
  const payload = {
    sub: api.privateSiteClaimSubject,
    iss: siteName,
    aud: 'test.suite',
    exp: expiry,
    name: siteName,
    user: 'user1',
  };

  return jwt.sign(payload, key, { algorithm: 'HS256' });
}

export function expectSubmissionVersion(version: any) {
  expect(version).toMatchObject({
    id: expect.any(String),
    date_created: expect.any(String),
    site_name: expect.any(String),
    status: expect.stringMatching(/PUBLISHED|REJECTED|REMOVED|APPROVED|PENDING/),
    submission_id: expect.any(String),
    submitted_by: {
      id: expect.any(String),
      name: expect.any(String),
    },

    kind: expect.objectContaining({ id: expect.any(String), name: expect.any(String) }),
    site_work: expect.objectContaining({
      id: expect.any(String),
      version_id: expect.any(String),
      title: expect.any(String),
      // date is left out when the work version has none.
      authors: expect.arrayContaining([
        {
          name: expect.any(String),
        },
      ]),
      canonical: expect.any(Boolean),
      cdn: expect.stringContaining('https://'),
      cdn_key: expect.any(String),
      date_created: expect.any(String),
      description: expect.any(String),
      links: expect.any(Object),
    }),
    links: expect.any(Object),
  });
}

export function expectSubmission(submission: any) {
  expect(submission).toMatchObject({
    id: expect.any(String),
    date_created: expect.any(String),
    kind: expect.objectContaining({ id: expect.any(String), name: expect.any(String) }),
    site_name: expect.stringMatching(/science|private|newscience/),
    submitted_by: {
      id: expect.any(String),
      name: expect.any(String),
    },
    links: {
      self: expect.stringMatching(/http:\/\/.*/),
      site: expect.stringMatching(/http:\/\/.*/),
      versions: expect.stringMatching(/http:\/\/.*/),
    },
    activity: expect.arrayContaining([
      expect.objectContaining({
        id: expect.any(String),
        activity_type: expect.any(String),
        activity_by: expect.objectContaining({
          id: expect.any(String),
          name: expect.any(String),
        }),
        kind: expect.any(String),
        date_created: expect.any(String),
        links: expect.any(Object),
        status: expect.stringMatching(/PUBLISHED|REJECTED|REMOVED|APPROVED|PENDING/),
        submission_id: expect.any(String),
        submission_version: {
          id: expect.any(String),
          date_created: expect.any(String),
        },
        work_version: {
          id: expect.any(String),
          date_created: expect.any(String),
        },
      }),
    ]),
  });

  // The submission DTO links to its versions (links.versions) rather than embedding them.
}

export function expectWork(workId: string, work: any) {
  // Every work has these. A work made from a title alone has no CDN content yet, so no
  // authors, date, description or content links; those are checked only when present.
  expect(work).toMatchObject({
    authors: expect.any(Array),
    date_created: expect.any(String),
    id: workId,
    links: expect.objectContaining({ self: expect.stringMatching('http[s]*://') }),
    title: expect.any(String),
    version_id: expect.any(String),
  });
  for (const author of work.authors) expect(author).toMatchObject({ name: expect.any(String) });
  if ('canonical' in work) expect(work.canonical).toEqual(expect.any(Boolean));
  if (work.cdn) {
    expect(work.cdn).toEqual(expect.stringContaining('https://'));
    expect(work.links).toMatchObject({
      thumbnail: expect.stringMatching('http[s]*://'),
      config: expect.stringMatching('http[s]*://'),
    });
  }
  // A work's key is optional and left out of the DTO when unset.
  if ('key' in work) expect(work.key).toEqual(expect.any(String));
  if (work.links.doi) expect(work.links.doi).toEqual(expect.stringMatching('https://doi.org/'));
}

export function expectWorkVersion(workVersion: any) {
  expect(workVersion).toMatchObject({
    id: expect.any(String),
    title: expect.any(String),
    authors: expect.arrayContaining([{ name: expect.any(String) }]),
    cdn: expect.stringContaining('https://'),
    // date: expect.any(String), TODO: this is not in the response
    date_created: expect.any(String),
    work_id: expect.any(String),
    description: expect.any(String),
    canonical: expect.any(Boolean),
    links: expect.objectContaining({
      config: expect.stringContaining('https://'),
      self: expect.stringContaining('http://'),
      social: expect.stringContaining('http://'),
      thumbnail: expect.stringContaining('http://'),
      work: expect.stringContaining('http://'),
    }),
  });
}

export function expectJob(
  job: any,
  {
    payload,
    results,
    status,
    messages,
  }: {
    payload?: Record<string, any>;
    results?: Record<string, any>;
    status?: JobStatus;
    messages?: string[];
  },
) {
  expect(Object.keys(job).length).toEqual(9);
  expect(job).toMatchObject({
    id: expect.any(String),
    date_created: expect.any(String),
    date_modified: expect.any(String),
    job_type: KnownJobTypes.CHECK,
    status: status ?? JobStatus.QUEUED,
    payload: expect.objectContaining(payload ?? {}),
    results: expect.objectContaining(results ?? {}),
    messages: expect.arrayContaining(messages ?? []),
    links: expect.objectContaining({
      self: expect.stringContaining('http://'),
    }),
  });
}

/** A job row; by default a QUEUED CHECK job with no owner and `{ test: 'payload' }`. */
export async function seedJob(
  id: string,
  opts: {
    job_type?: string;
    status?: JobStatus;
    invoked_by_id?: string | null;
    payload?: Record<string, any>;
    results?: Record<string, any>;
  } = {},
) {
  const date = new Date().toISOString();
  await prisma.job.create({
    data: {
      id,
      date_created: date,
      date_modified: date,
      job_type: opts.job_type ?? KnownJobTypes.CHECK,
      status: opts.status ?? JobStatus.QUEUED,
      payload: opts.payload ?? { test: 'payload' },
      results: opts.results,
      invoked_by_id: opts.invoked_by_id ?? null,
      messages: [],
    },
  });
}

export async function deleteJob(id: string) {
  await prisma.job.delete({
    where: {
      id,
    },
  });
}

export async function createTestUser(
  role: SystemRole = SystemRole.USER,
  options: {
    pending?: boolean;
    disabled?: boolean;
    siteRoles?: { siteName: string; role: SiteRole }[];
    roles?: string[]; // Array of role names to assign to the user
  } = {},
) {
  // Log database connection details
  console.log('Database URL:', process.env.DATABASE_URL);
  console.log('Prisma Client Config:', prisma.$connect);

  try {
    // Spec files run in parallel, so a timestamp alone can collide.
    const unique = `${Date.now()}-${randomUUID().slice(0, 8)}`;
    const user = await prisma.user.create({
      data: {
        id: `test-user-${unique}`,
        email: `test-${unique}@example.com`,
        display_name: `Test User ${role}`,
        system_role: role,
        date_created: new Date().toISOString(),
        date_modified: new Date().toISOString(),
        username: 'test',
        pending: options.pending ?? false,
        disabled: options.disabled ?? false,
      },
    });

    // Create site roles if provided
    if (options.siteRoles && options.siteRoles.length > 0) {
      for (const siteRole of options.siteRoles) {
        // First, get or create the site
        let site = await prisma.site.findUnique({
          where: { name: siteRole.siteName },
        });

        if (!site) {
          site = await prisma.site.create({
            data: {
              id: `site-${siteRole.siteName}-${Date.now()}`,
              name: siteRole.siteName,
              title: `Test Site ${siteRole.siteName}`,
              date_created: new Date().toISOString(),
              date_modified: new Date().toISOString(),
              metadata: {},
            },
          });
        }

        // Create the site user relationship
        await prisma.siteUser.create({
          data: {
            id: `site-user-${user.id}-${site.id}-${Date.now()}`,
            user_id: user.id,
            site_id: site.id,
            role: siteRole.role,
            date_created: new Date().toISOString(),
            date_modified: new Date().toISOString(),
          },
        });
      }
    }

    // Assign roles if provided
    if (options.roles && options.roles.length > 0) {
      for (const roleName of options.roles) {
        // Find the role by name
        const userRole = await prisma.role.findUnique({
          where: { name: roleName },
        });

        if (userRole) {
          await prisma.userRole.create({
            data: {
              id: `test-user-role-${user.id}-${roleName}-${Date.now()}`,
              user_id: user.id,
              role_id: userRole.id,
              date_created: new Date().toISOString(),
              date_modified: new Date().toISOString(),
            },
          });
        } else {
          console.warn(`Role '${roleName}' not found, skipping assignment`);
        }
      }
    }

    // Get site roles for this user (after creating them)
    const siteRoles = await prisma.siteUser.findMany({
      where: { user_id: user.id },
      include: { site: true },
    });

    const siteRolesInfo =
      siteRoles.length > 0
        ? siteRoles.map((sr) => `${sr.site.name}:${sr.role}`).join(', ')
        : 'none';

    // Get assigned roles for this user
    const userRoles = await prisma.userRole.findMany({
      where: { user_id: user.id },
      include: { role: true },
    });

    const rolesInfo =
      userRoles.length > 0 ? userRoles.map((ur) => ur.role.name).join(', ') : 'none';

    console.log('Created test user:', {
      ...user,
      site_roles: siteRolesInfo,
      roles: rolesInfo,
    });

    // Track the user for cleanup
    testUserIds.push(user.id);
    return user;
  } catch (error) {
    console.error('Error creating test user:', error);
    throw error;
  }
}

/**
 * Helper function to create a test user with platform admin role
 * Uses role assignment rather than legacy system-role enum values
 */
export async function createTestUserWithPlatformAdminRole(
  options: {
    pending?: boolean;
    disabled?: boolean;
    siteRoles?: { siteName: string; role: SiteRole }[];
  } = {},
) {
  return createTestUser(SystemRole.USER, {
    ...options,
    roles: ['platform-admin'],
  });
}

/** A signed-in user with no system admin role and no role on any site. */
export async function createUserWithoutSiteRoles(): Promise<TestUser> {
  const user = await createTestUser(SystemRole.USER);
  return {
    id: user.id,
    email: user.email ?? `${user.id}@example.com`,
    email_verified: true,
    display_name: user.display_name ?? 'Test User',
  };
}

/** A seeded submission version on the site, as preview and submission tests need real ids. */
export async function findSubmissionVersion(siteName: string) {
  return prisma.submissionVersion.findFirstOrThrow({
    where: { submission: { site: { name: siteName } } },
    select: { id: true, submission_id: true },
  });
}

/** The ADMIN SystemRoleScope row, for a group's admin_scopes_without (tests/matrix/adminScopesWithout.ts). */
export const adminRoleScopeStore: AdminRoleScopeStore = {
  async read() {
    const row = await prisma.systemRoleScope.findUnique({
      where: { role: SystemRole.ADMIN },
      select: { scopes: true, date_created: true, date_modified: true },
    });
    return row ? { ...row, scopes: row.scopes as string[] } : null;
  },
  async write(row) {
    await prisma.systemRoleScope.upsert({
      where: { role: SystemRole.ADMIN },
      create: { role: SystemRole.ADMIN, ...row },
      update: row,
    });
  },
  async remove() {
    await prisma.systemRoleScope.deleteMany({ where: { role: SystemRole.ADMIN } });
  },
};

export async function generateTestToken(user: UserDBO) {
  const config = await loadTestConfig();
  const fullConfig = config.fullConfig as any;

  return createSessionToken(
    user,
    fullConfig.api.sessionTokenAudience,
    fullConfig.api.sessionTokenIssuer,
    'Test token',
    fullConfig.api.tokenConfigUrl,
    fullConfig.api.jwtSigningSecret,
  );
}

/**
 * A user API token for `user`, as Settings › Tokens mints it: a `UserToken` row and a token signed
 * for `/v1/login`. The cleanup helpers delete the row with the user.
 */
export async function generateTestApiToken(user: UserDBO) {
  const config = await loadTestConfig();
  const fullConfig = config.fullConfig as any;
  const now = new Date().toISOString();
  const row = await prisma.userToken.create({
    data: {
      id: randomUUID(),
      user_id: user.id,
      description: 'Test API token',
      date_created: now,
      date_modified: now,
    },
  });

  return createUserToken(
    user,
    row.id,
    fullConfig.api.userTokenAudience,
    fullConfig.api.userTokenIssuer,
    row.description,
    fullConfig.api.tokenConfigUrl,
    fullConfig.api.jwtSigningSecret,
  );
}

export async function cleanupTestUser(userId: string) {
  try {
    await prisma.userToken.deleteMany({ where: { user_id: userId } });
    await prisma.user.delete({
      where: { id: userId },
    });
    // Remove from tracking array
    const index = testUserIds.indexOf(userId);
    if (index > -1) {
      testUserIds.splice(index, 1);
    }
  } catch (error) {
    console.error(`Error cleaning up test user ${userId}:`, error);
  }
}

// Cleanup all test users
export async function cleanupAllTestUsers() {
  console.log('Cleaning up all test users...');
  const errors: Error[] = [];

  for (const userId of testUserIds) {
    try {
      await prisma.userToken.deleteMany({ where: { user_id: userId } });
      await prisma.user.delete({
        where: { id: userId },
      });
    } catch (error) {
      console.error(`Error cleaning up test user ${userId}:`, error);
      errors.push(error as Error);
    }
  }

  // Clear the tracking array
  testUserIds.length = 0;

  if (errors.length > 0) {
    console.error('Errors during test user cleanup:', errors);
  }
}
