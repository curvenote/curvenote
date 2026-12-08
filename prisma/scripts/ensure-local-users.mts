/**
 * Brings the local users (prisma/local-users.mts) in the dev database in line with that list, and
 * ensures each one's email/password account exists in the development Firebase project, with the
 * user's id as its Firebase UID. Safe to run again.
 *
 * When the dev app-config uses the Firebase Auth emulator (auth.firebase.emulator), it also gives
 * each local user a stand-in Google identity, and adds every Google user in the dev database that
 * the emulator lacks, under the user's own id and Google account, so the emulator's Google sign-in
 * offers all of them and signs in as the existing user.
 *
 *   tsx prisma/scripts/ensure-local-users.mts
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getLowLevelPrismaClient } from '@curvenote/scms-db';
import { getConfig } from '../../packages/scms-server/src/app-config.server.js';
import { getServerAuth } from '../../packages/scms-server/src/modules/database/firebase/firebase.server.js';
import { LOCAL_USERS, localUserPassword } from '../local-users.mjs';
import { ensureLocalUsersInDatabase } from '../local-users-db.mjs';
import { httpService, postgresService, waitForServices } from './wait-for-services.mjs';

// firebase-admin isn't a dependency of this folder; take its type from the Auth we use.
type UserImportRecord = Parameters<
  Awaited<ReturnType<typeof getServerAuth>>['importUsers']
>[0][number];

// getConfig caches, so loading the development config first is what getServerAuth uses too.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const config = await getConfig(
  { environmentOverride: 'development', directory: path.join(root, 'platform/scms') },
  { directory: root },
);
const emulator = config.auth?.firebase?.emulator;
const keyfile = config.auth?.firebase?.secretKeyfile;
if (!emulator && !keyfile)
  throw new Error('auth.firebase.secretKeyfile is missing from the development app-config');

// dx:up runs this straight after `docker compose up`: wait for what it connects to, and say which
// service and port when one never answers (the stack is down, or the config names the wrong one).
try {
  await waitForServices([
    postgresService(config.api.databaseUrl),
    ...(emulator ? [httpService('Firebase Auth emulator', emulator.host)] : []),
  ]);
} catch (error) {
  console.error(`❌ ${(error as Error).message}`);
  process.exit(1);
}

const project = emulator
  ? `${emulator.projectId} (emulator at ${emulator.host})`
  : JSON.parse(keyfile!).project_id;
const auth = await getServerAuth();
const prisma = await getLowLevelPrismaClient(config.api.databaseUrl);

// dx:up runs this before the first migration on a new database: check rather than let a query
// fail, which Prisma logs as an error.
const [{ databaseReady }] = await prisma.$queryRaw<{ databaseReady: boolean }[]>`
  SELECT to_regclass('public."User"') IS NOT NULL AS "databaseReady"`;
if (databaseReady) {
  console.log('Local users in the dev database:');
  await ensureLocalUsersInDatabase(prisma);
} else {
  console.log('Skipped the dev database: it has no tables yet');
}

for (const [profile, { id, email, displayName }] of Object.entries(LOCAL_USERS)) {
  const password = localUserPassword(profile as keyof typeof LOCAL_USERS);
  const account = { email, password, displayName, emailVerified: true };
  let record: Awaited<ReturnType<typeof auth.getUser>>;
  try {
    await auth.getUser(id);
    record = await auth.updateUser(id, account);
    console.log(`✓ Updated ${email} in Firebase project ${project}`);
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
    record = await auth.createUser({ uid: id, ...account });
    console.log(`✓ Created ${email} in Firebase project ${project}`);
  }
  // Emulator only: a stand-in Google identity lists the user in the emulator's Google sign-in
  // chooser, so a person signs in as them with one click. Never in a real Firebase project. The
  // chooser shows the identity's own name, so a renamed user's is linked again.
  const google = record.providerData.find(({ providerId }) => providerId === 'google.com');
  if (emulator && (google?.displayName !== displayName || google?.email !== email)) {
    if (google) await auth.updateUser(id, { providersToUnlink: ['google.com'] });
    await auth.updateUser(id, {
      providerToLink: { providerId: 'google.com', uid: id, email, displayName },
    });
    console.log(`  ✓ Listed ${email} in the emulator's Google sign-in`);
  }
}

try {
  if (emulator && databaseReady) {
    const users = await prisma.user.findMany({
      where: { primaryProvider: 'google' },
      select: {
        id: true,
        email: true,
        display_name: true,
        linkedAccounts: {
          where: { provider: 'google' },
          select: { idAtProvider: true, email: true },
        },
      },
    });
    const records: UserImportRecord[] = users.flatMap(
      ({ id, email, display_name, linkedAccounts }) => {
        const google = linkedAccounts[0];
        if (!google?.idAtProvider) return [];
        const displayName = display_name ?? undefined;
        return [
          {
            uid: id,
            email: email ?? google.email ?? undefined,
            displayName,
            emailVerified: true,
            providerData: [
              {
                uid: google.idAtProvider,
                providerId: 'google.com',
                email: google.email ?? email ?? undefined,
                displayName,
              },
            ],
          },
        ];
      },
    );

    // Import only the missing ones: importing replaces an account, and would drop a password.
    const missing: UserImportRecord[] = [];
    for (let i = 0; i < records.length; i += 100) {
      const batch = records.slice(i, i + 100);
      const { notFound } = await auth.getUsers(batch.map(({ uid }) => ({ uid })));
      const notFoundUids = new Set(
        notFound.map((identifier) => (identifier as { uid: string }).uid),
      );
      missing.push(...batch.filter(({ uid }) => notFoundUids.has(uid)));
    }
    for (let i = 0; i < missing.length; i += 1000) {
      const result = await auth.importUsers(missing.slice(i, i + 1000));
      for (const { index, error } of result.errors) {
        console.error(`✗ ${missing[i + index].email}: ${error.message}`);
      }
    }
    console.log(
      `✓ ${missing.length} of ${records.length} Google user(s) in the dev database added to Firebase project ${project}`,
    );
  }
} finally {
  await prisma.$disconnect();
}
