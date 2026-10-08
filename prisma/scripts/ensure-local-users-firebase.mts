/**
 * Ensures every local user's email/password account exists in the development Firebase project,
 * with the Firebase UID the dev seed gives that user. Safe to run again.
 *
 *   bun run dev:local-users
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfig } from '../../packages/scms-server/src/app-config.server.js';
import { getServerAuth } from '../../packages/scms-server/src/modules/database/firebase/firebase.server.js';
import { LOCAL_USERS, localUserPassword } from '../local-users.mjs';

// getConfig caches, so loading the development config first is what getServerAuth uses too.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const config = await getConfig(
  { environmentOverride: 'development', directory: path.join(root, 'platform/scms') },
  { directory: root },
);
const keyfile = config.auth?.firebase?.secretKeyfile;
if (!keyfile)
  throw new Error('auth.firebase.secretKeyfile is missing from the development app-config');

const project = JSON.parse(keyfile).project_id;
const auth = await getServerAuth();

for (const [profile, { id, email, displayName }] of Object.entries(LOCAL_USERS)) {
  const password = localUserPassword(profile as keyof typeof LOCAL_USERS);
  const account = { email, password, displayName, emailVerified: true };
  try {
    await auth.getUser(id);
    await auth.updateUser(id, account);
    console.log(`✓ Updated ${email} in Firebase project ${project}`);
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
    await auth.createUser({ uid: id, ...account });
    console.log(`✓ Created ${email} in Firebase project ${project}`);
  }
}
