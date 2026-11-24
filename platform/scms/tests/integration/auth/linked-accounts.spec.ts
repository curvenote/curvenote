/* eslint-disable import/no-extraneous-dependencies */
import { describe, test, expect } from 'vitest';
import { uuidv7 } from 'uuidv7';
import {
  dbAddConfirmedEmailAddress,
  dbCreateUserWithPrimaryLinkedAccount,
  dbUpsertLinkedUserLinkedAccount,
  dbUpsertPendingLinkedAccount,
  getPrismaClient,
  withSessionVersion,
} from '@curvenote/scms-server';
import type { AuthenticatedUser } from '@curvenote/scms-server';

/**
 * Writing linked accounts against the test database. One account per provider and user is a
 * partial unique index (every provider but email), and each email address once per user is
 * another, so these writes can't be Prisma upserts: Postgres can't match an `ON CONFLICT` with no
 * `WHERE` to a partial index. Each is written twice here, to make it and then to update it.
 */

const newAddress = () => `linked-accounts-${uuidv7()}@example.com`;

async function googleUser() {
  const email = newAddress();
  const { id } = await dbCreateUserWithPrimaryLinkedAccount({
    email,
    primaryProvider: 'google',
    profile: { id: `google-${uuidv7()}`, email },
  });
  return { id, email };
}

async function accounts(userId: string) {
  const prisma = await getPrismaClient();
  return prisma.userLinkedAccount.findMany({ where: { user_id: userId } });
}

describe('Linked accounts', () => {
  test('a pending link to another provider is made, then made again in place', async () => {
    const { id } = await googleUser();
    const first = await dbUpsertPendingLinkedAccount(id, 'orcid');
    const again = await dbUpsertPendingLinkedAccount(id, 'orcid');
    expect(again.id).toBe(first.id);
    expect(again.pending).toBe(true);
    expect((await accounts(id)).filter((a) => a.provider === 'orcid')).toHaveLength(1);
  });

  test('signing in with a provider links it, then updates its profile', async () => {
    const { id } = await googleUser();
    const idAtProvider = `okta-${uuidv7()}`;
    const first = await dbUpsertLinkedUserLinkedAccount('okta', id, {
      idAtProvider,
      profile: { name: 'First' },
    });
    const again = await dbUpsertLinkedUserLinkedAccount('okta', id, {
      idAtProvider,
      profile: { name: 'Second' },
    });
    expect(again.id).toBe(first.id);
    expect(again.profile).toEqual({ name: 'Second' });
    expect((await accounts(id)).filter((a) => a.provider === 'okta')).toHaveLength(1);
  });

  test('an address a provider verified is added confirmed, and adding it again keeps one', async () => {
    const { id, email } = await googleUser();
    const first = await dbAddConfirmedEmailAddress(id, email);
    const again = await dbAddConfirmedEmailAddress(id, email.toUpperCase());
    expect(again.id).toBe(first.id);
    expect(again).toMatchObject({ provider: 'email', idAtProvider: email, pending: false });
    expect((await accounts(id)).filter((a) => a.provider === 'email')).toHaveLength(1);
    const prisma = await getPrismaClient();
    const user = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(user.primary_email).toBe(first.id);
  });
});

describe('Sessions', () => {
  test('every sign-in records when it signed in, for the first-address rule', async () => {
    const { id } = await googleUser();
    const before = Date.now();
    const user = await withSessionVersion<AuthenticatedUser>({
      userId: id,
      primaryProvider: 'google',
      provider: 'google',
      pending: false,
      ready_for_approval: false,
    });
    expect(Date.parse(user.signedInAt!)).toBeGreaterThanOrEqual(before);
    expect(user.sessionVersion).toBe(0);
  });
});
