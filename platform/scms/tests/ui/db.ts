import { getLowLevelPrismaClient } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';
import { LOCAL_USERS, type LocalUserProfile } from '../../../../prisma/local-users.mjs';

/**
 * The UI tests' database (journals_ui, or UI_DATABASE_URL), for putting a seeded user back as the
 * seed left it after a test that changes what can't be changed back in the browser.
 */
async function uiDb() {
  const url = process.env.UI_DATABASE_URL;
  if (!url) throw new Error('UI_DATABASE_URL is not set: run the tests with bun run test:ui');
  return getLowLevelPrismaClient(url);
}

/**
 * Adds an address no code has confirmed to a local user's account, as Add email leaves one
 * before its code is entered. Returns a function that removes it again.
 */
export async function addUnconfirmedAddress(profile: LocalUserProfile, address: string) {
  const { id } = LOCAL_USERS[profile];
  const prisma = await uiDb();
  const now = new Date().toISOString();
  const account = await prisma.userLinkedAccount.create({
    data: {
      id: uuidv7(),
      user_id: id,
      provider: 'email',
      idAtProvider: address,
      email: address,
      profile: { id: address, email: address },
      pending: true,
      date_created: now,
      date_modified: now,
    },
  });
  return async () => {
    await prisma.userLinkedAccount.delete({ where: { id: account.id } });
  };
}

/**
 * Links an account to a local user, with the picture its provider holds when `photoURL` is given.
 * Every local user already has a Google account by the time the tests run: that one gets the picture.
 * Returns a function that puts the user's linked accounts back as they were.
 */
export async function addLinkedAccount(
  profile: LocalUserProfile,
  { provider, photoURL }: { provider: string; photoURL?: string },
) {
  const { id } = LOCAL_USERS[profile];
  const prisma = await uiDb();
  const picture = photoURL ? { photoURL } : {};
  const seeded = await prisma.userLinkedAccount.findFirst({ where: { user_id: id, provider } });
  if (seeded) {
    await prisma.userLinkedAccount.update({
      where: { id: seeded.id },
      data: { profile: { ...(seeded.profile as object), ...picture } },
    });
    return async () => {
      await prisma.userLinkedAccount.update({
        where: { id: seeded.id },
        data: { profile: seeded.profile as object },
      });
    };
  }
  const now = new Date().toISOString();
  const account = await prisma.userLinkedAccount.create({
    data: {
      id: uuidv7(),
      user_id: id,
      provider,
      idAtProvider: `ui-${provider}-${id}`,
      profile: { id: `ui-${provider}-${id}`, ...picture },
      pending: false,
      date_created: now,
      date_modified: now,
    },
  });
  return async () => {
    await prisma.userLinkedAccount.delete({ where: { id: account.id } });
  };
}

/**
 * Resets a local user's My Account and Linked Accounts settings to the seed's: their display
 * name, no username, no photo, and primary sign-in `firebase-email`
 * (`prisma/local-users-db.mts`).
 */
export async function resetAccountSettings(profile: LocalUserProfile) {
  const { id, displayName } = LOCAL_USERS[profile];
  const prisma = await uiDb();
  const user = await prisma.user.findUniqueOrThrow({ where: { id }, select: { data: true } });
  const { profile: _profile, ...data } = (user.data ?? {}) as Record<string, unknown>;
  await prisma.user.update({
    where: { id },
    data: {
      display_name: displayName,
      username: null,
      primaryProvider: 'firebase-email',
      data: data as object,
      date_modified: new Date().toISOString(),
    },
  });
}
