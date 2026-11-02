import { readFileSync } from 'node:fs';

/**
 * Local-only accounts that sign in with email and password, so scripts and headless browsers
 * (CI, for one) can log in without Google, as each kind of user. Seeded only
 * outside production; `bun run dev:local-users` also brings an existing dev
 * database in line with this list.
 *
 * Each id is also the account's Firebase UID: SCMS looks users up by Firebase UID, so
 * `bun run dev:local-users` creates every Firebase account here with its exact id.
 *
 * Passwords are not committed: they are read from prisma/.local-users.secrets.json.
 */

export type LocalUser = {
  id: string;
  email: string;
  displayName: string;
  systemRole: 'ADMIN' | 'USER';
  /** Holds the platform-admin role. */
  platformAdmin: boolean;
  /** Sites (by name) the user is ADMIN on, or 'all' for every site in the database. */
  siteAdmin: 'all' | readonly string[];
  /** OWNER of every work the dev seed creates. */
  ownsSeededWorks: boolean;
  /** When to sign in as this user. */
  use: string;
};

/** Every local user also holds every feature flag role (prisma/feature-flag-roles.mts). */
export const LOCAL_USERS = {
  systemAdmin: {
    id: 'local-admin-system',
    email: 'local-admin-system@curvenote.example',
    displayName: 'Local Admin (Basic)',
    systemRole: 'ADMIN',
    platformAdmin: false,
    siteAdmin: [],
    ownsSeededWorks: false,
    use: 'What the system admin role gives without platform admin or sites',
  },
  adminEverything: {
    id: 'local-admin-everything',
    email: 'local-admin-everything@curvenote.example',
    displayName: 'Local Admin (Everything)',
    systemRole: 'ADMIN',
    platformAdmin: true,
    siteAdmin: 'all',
    ownsSeededWorks: true,
    use: 'General screenshots: sees every screen, site and seeded work',
  },
  platformAdmin: {
    id: 'local-platform-admin',
    email: 'local-platform-admin@curvenote.example',
    displayName: 'Local Platform Admin',
    systemRole: 'USER',
    platformAdmin: true,
    siteAdmin: [],
    ownsSeededWorks: false,
    use: 'Platform admin screens, as an admin who runs no site',
  },
  siteAdminCurveSpace: {
    id: 'local-site-admin-curve-space',
    email: 'local-site-admin-curve-space@curvenote.example',
    displayName: 'Local Site Admin (Curve Space)',
    systemRole: 'USER',
    platformAdmin: false,
    siteAdmin: ['curve-space'],
    ownsSeededWorks: false,
    use: 'A site admin of one site (Curve Space): what they see there, and what other sites hide',
  },
  user: {
    id: 'local-user',
    email: 'local-user@curvenote.example',
    displayName: 'Local User',
    systemRole: 'USER',
    platformAdmin: false,
    siteAdmin: [],
    ownsSeededWorks: true,
    use: 'What a signed-in author sees: owns the seeded works; no admin roles or sites',
  },
} as const satisfies Record<string, LocalUser>;

export type LocalUserProfile = keyof typeof LOCAL_USERS;

export const LOCAL_USERS_SECRETS = new URL('./.local-users.secrets.json', import.meta.url);

export function localUserPassword(profile: LocalUserProfile): string {
  let passwords: Partial<Record<LocalUserProfile, string>>;
  try {
    passwords = JSON.parse(readFileSync(LOCAL_USERS_SECRETS, 'utf8'));
  } catch {
    throw new Error(
      `No local users' passwords at ${LOCAL_USERS_SECRETS.pathname}`,
    );
  }
  const password = passwords[profile];
  if (!password)
    throw new Error(`No password for local user "${profile}" in ${LOCAL_USERS_SECRETS.pathname}`);
  return password;
}
