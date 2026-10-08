import { readFileSync } from 'node:fs';

/**
 * Local-only accounts that sign in with email and password, so scripts and headless browsers
 * (CI, for one) can log in without Google. Seeded only outside production.
 *
 * Each id is also the account's Firebase UID: SCMS looks users up by Firebase UID, so
 * `bun run dev:local-users` creates every Firebase account here with its exact id.
 *
 * Passwords are not committed: they are read from prisma/.local-users.secrets.json.
 */
export const LOCAL_USERS = {
  admin: {
    id: 'local-admin',
    email: 'local-admin@curvenote.example',
    displayName: 'Local Admin',
  },
} as const;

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
