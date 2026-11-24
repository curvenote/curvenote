/**
 * Users by role, as `getUserById` loads them (`S/context.server.ts`), for every auth test.
 *
 * Each helper returns a fresh object, so a test may change what it gets. Nothing here imports a
 * test runner: test files keep their own `vi.mock`s.
 */
import { SiteRole, SystemRole, WorkRole } from '@curvenote/scms-db';
import { app, system } from '@curvenote/scms-core/server';
import type { UserWithRolesDBO } from '../backend/db.types.js';
import { ADMIN_SYSTEM_SCOPES } from '../backend/adminScopes.js';
import { DEFAULT_SYSTEM_ROLE_SCOPES } from '../backend/roles.server.js';

export const TEST_IDS = {
  serviceAccount: 'sa-1',
  origin: 'https://scms.test',
} as const;

export const FIXTURE_SITES = {
  science: { id: 'site-science', name: 'science' },
  other: { id: 'site-other', name: 'other' },
} as const;

export const FIXTURE_WORKS = {
  mine: { id: 'work-mine' },
  other: { id: 'work-other' },
} as const;

/** The full user shape: every helper, every wrapper mock and `principalForUser` accept it. */
export type FixtureUser = UserWithRolesDBO;

export type FixtureSite = { id: string; name: string; title?: string };
export type FixtureWork = { id: string };

export type MakeUserOptions = {
  id?: string;
  system_role?: SystemRole;
  /** Defaults to the code default for `system_role`. `null` drops the key (code-default fallback). */
  system_scopes?: string[] | null;
  site_roles?: { site: FixtureSite; role: SiteRole }[];
  work_roles?: { work_id: string; role: WorkRole }[];
  custom_roles?: { name: string; scopes: string[] }[];
  disabled?: boolean;
  pending?: boolean;
  ready_for_approval?: boolean;
  email?: string | null;
  display_name?: string | null;
};

const CREATED = '2026-01-01T00:00:00.000Z';
let counter = 0;

/** A user as `getUserById` loads it. A fresh object every call. */
export function makeUser(opts: MakeUserOptions = {}): FixtureUser {
  counter += 1;
  const id = opts.id ?? `user-${counter}`;
  const systemRole = opts.system_role ?? SystemRole.USER;
  const user: FixtureUser = {
    id,
    date_created: CREATED,
    date_modified: CREATED,
    email: opts.email === undefined ? `${id}@example.test` : opts.email,
    username: null,
    primaryProvider: null,
    primary_email: null,
    session_version: 0,
    display_name: opts.display_name === undefined ? `User ${id}` : opts.display_name,
    system_role: systemRole,
    pending: opts.pending ?? false,
    disabled: opts.disabled ?? false,
    ready_for_approval: opts.ready_for_approval ?? false,
    data: null,
    site_roles: (opts.site_roles ?? []).map(({ site, role }, i) => ({
      id: `${id}-site-role-${i}`,
      date_created: CREATED,
      date_modified: CREATED,
      role,
      site_id: site.id,
      user_id: id,
      site: { id: site.id, name: site.name, title: site.title ?? site.name },
    })),
    work_roles: (opts.work_roles ?? []).map(({ work_id, role }, i) => ({
      id: `${id}-work-role-${i}`,
      date_created: CREATED,
      date_modified: CREATED,
      role,
      work_id,
      user_id: id,
    })),
    linkedAccounts: [],
    roles: (opts.custom_roles ?? []).map(({ name, scopes }, i) => ({
      id: `${id}-user-role-${i}`,
      user_id: id,
      role_id: `role-${name}`,
      date_created: CREATED,
      date_modified: CREATED,
      role: {
        id: `role-${name}`,
        date_created: CREATED,
        date_modified: CREATED,
        name,
        title: name,
        description: name,
        scopes: [...scopes],
        createdBy: 'system',
      },
    })),
  };
  if (opts.system_scopes !== null) {
    user.system_scopes = [...(opts.system_scopes ?? DEFAULT_SYSTEM_ROLE_SCOPES[systemRole])];
  }
  return user;
}

export const users = {
  user: () => makeUser(),
  pending: () => makeUser({ pending: true }),
  disabled: () => makeUser({ disabled: true }),
  readyForApproval: () => makeUser({ ready_for_approval: true }),
  systemAdmin: () => makeUser({ system_role: SystemRole.ADMIN, system_scopes: [system.admin] }),
  /** USER with the `platform-admin` custom role, as `prisma/seed.mts` makes it. */
  platformAdmin: () =>
    makeUser({ custom_roles: [{ name: 'platform-admin', scopes: [app.platform.admin] }] }),
  serviceAccount: () =>
    makeUser({
      id: TEST_IDS.serviceAccount,
      system_role: SystemRole.SYSTEM_SERVICE,
      system_scopes: [system.admin],
      email: 'service@scms.test',
      display_name: 'Submissions service account',
    }),
  siteAdmin: (site: FixtureSite = FIXTURE_SITES.science) =>
    makeUser({ site_roles: [{ site, role: SiteRole.ADMIN }] }),
  siteMember: (site: FixtureSite = FIXTURE_SITES.science) =>
    makeUser({ site_roles: [{ site, role: SiteRole.MEMBER }] }),
  siteSubmitter: (site: FixtureSite = FIXTURE_SITES.science) =>
    makeUser({ site_roles: [{ site, role: SiteRole.SUBMITTER }] }),
  workOwner: (w: FixtureWork = FIXTURE_WORKS.mine) =>
    makeUser({ work_roles: [{ work_id: w.id, role: WorkRole.OWNER }] }),
  workContributor: (w: FixtureWork = FIXTURE_WORKS.mine) =>
    makeUser({ work_roles: [{ work_id: w.id, role: WorkRole.CONTRIBUTOR }] }),
  workViewer: (w: FixtureWork = FIXTURE_WORKS.mine) =>
    makeUser({ work_roles: [{ work_id: w.id, role: WorkRole.VIEWER }] }),
  customRole: (scopes: string[]) => makeUser({ custom_roles: [{ name: 'custom', scopes }] }),
  /** An ADMIN holding the explicit ADMIN list (`ADMIN_SYSTEM_SCOPES`) as its system scopes. */
  explicitAdmin: () =>
    makeUser({ system_role: SystemRole.ADMIN, system_scopes: [...ADMIN_SYSTEM_SCOPES] }),
  /** An ADMIN whose loaded system scopes are the explicit ADMIN list without `scope`. */
  systemAdminWithout: (scope: string) =>
    makeUser({
      system_role: SystemRole.ADMIN,
      system_scopes: ADMIN_SYSTEM_SCOPES.filter((s) => s !== scope),
    }),
};

/** Who can call a route, in the order the persona sweep lists them. Anonymous makes no user. */
export const PERSONAS: readonly { name: string; make(): FixtureUser | undefined }[] = [
  { name: 'anonymous', make: () => undefined },
  { name: 'pending', make: users.pending },
  { name: 'disabled', make: users.disabled },
  { name: 'user', make: users.user },
  { name: 'site-admin', make: () => users.siteAdmin() },
  { name: 'site-member', make: () => users.siteMember() },
  { name: 'site-submitter', make: () => users.siteSubmitter() },
  { name: 'work-owner', make: () => users.workOwner() },
  { name: 'work-contributor', make: () => users.workContributor() },
  { name: 'work-viewer', make: () => users.workViewer() },
  { name: 'platform-admin', make: users.platformAdmin },
  { name: 'system-admin', make: users.systemAdmin },
  { name: 'service-account', make: users.serviceAccount },
];
