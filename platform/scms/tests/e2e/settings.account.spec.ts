// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeAll, describe, expect, test } from 'vitest';
import { uuidv7 } from 'uuidv7';
import { getLowLevelPrismaClient, SystemRole } from '@curvenote/scms-db';
import { createTestUser, generateTestToken } from './helpers';

/**
 * One user can't change another user's profile. My Account and Linked Accounts act on the
 * signed-in user only, whatever the form says: each test sends user A's session with fields
 * naming user B, then checks what was stored for both.
 */

const BASE = 'http://localhost:3032';
const prisma = await getLowLevelPrismaClient();
const now = () => new Date().toISOString();

type Persona = { id: string; email: string; session: string };
let a: Persona;
let b: Persona;

/** Fields that name user B, sent along with each of A's requests. */
const naming = (user: Persona) => ({
  userId: user.id,
  user_id: user.id,
  id: user.id,
  email: user.email,
});

async function post(path: string, session: string, fields: Record<string, string>) {
  return fetch(`${BASE}${path}`, {
    method: 'POST',
    body: new URLSearchParams(fields),
    redirect: 'manual',
    headers: {
      Authorization: `Bearer ${session}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  });
}

async function persona(): Promise<Persona> {
  const user = await createTestUser(SystemRole.USER);
  return { id: user.id, email: user.email!, session: await generateTestToken(user as never) };
}

/** Two linked accounts, so the configured provider (firebase) isn't the only or primary sign-in. */
async function linkTwoAccounts(userId: string) {
  for (const provider of ['firebase', 'orcid']) {
    await prisma.userLinkedAccount.create({
      data: {
        id: uuidv7(),
        date_created: now(),
        date_linked: now(),
        provider,
        idAtProvider: `${provider}-${userId}`,
        pending: false,
        user_id: userId,
      },
    });
  }
  await prisma.user.update({ where: { id: userId }, data: { primaryProvider: 'orcid' } });
}

const linkedAccounts = (userId: string) =>
  prisma.userLinkedAccount.findMany({
    where: { user_id: userId },
    select: { provider: true, pending: true },
    orderBy: { provider: 'asc' },
  });

beforeAll(async () => {
  a = await persona();
  b = await persona();
});

describe("one user can't change another user's profile", () => {
  test('the display name saved is the signed-in user’s', async () => {
    const before = await prisma.user.findUniqueOrThrow({ where: { id: b.id } });
    const res = await post('/app/settings/account', a.session, {
      intent: 'profile',
      displayName: 'Changed by A',
      ...naming(b),
    });
    expect(res.status).toBe(200);
    const [afterA, afterB] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: a.id } }),
      prisma.user.findUniqueOrThrow({ where: { id: b.id } }),
    ]);
    expect(afterA.display_name).toBe('Changed by A');
    expect(afterB.display_name).toBe(before.display_name);
    expect(afterB.date_modified).toBe(before.date_modified);
  });

  test('the notifications switch is the signed-in user’s', async () => {
    const res = await post('/app/settings/account', a.session, {
      intent: 'notifications',
      notifications: 'off',
      ...naming(b),
    });
    expect(res.status).toBe(200);
    const [unsubscribedA, unsubscribedB] = await Promise.all([
      prisma.unsubscribedEmail.findUnique({ where: { email: a.email } }),
      prisma.unsubscribedEmail.findUnique({ where: { email: b.email } }),
    ]);
    expect(unsubscribedA).not.toBeNull();
    expect(unsubscribedB).toBeNull();
  });

  test('linking and unlinking change the signed-in user’s accounts only', async () => {
    await linkTwoAccounts(a.id);
    await linkTwoAccounts(b.id);
    const beforeB = await linkedAccounts(b.id);

    const unlink = await post('/app/settings/linked-accounts', a.session, {
      intent: 'unlink',
      provider: 'firebase',
      ...naming(b),
    });
    expect(unlink.status).toBe(200);
    expect(await linkedAccounts(a.id)).toEqual([{ provider: 'orcid', pending: false }]);
    expect(await linkedAccounts(b.id)).toEqual(beforeB);

    const link = await post('/app/settings/linked-accounts', a.session, {
      intent: 'link',
      provider: 'firebase',
      ...naming(b),
    });
    expect(link.status).toBe(200);
    expect(await linkedAccounts(a.id)).toEqual([
      { provider: 'firebase', pending: true },
      { provider: 'orcid', pending: false },
    ]);
    expect(await linkedAccounts(b.id)).toEqual(beforeB);
  });

  test('confirming an email address acts on the signed-in user’s only', async () => {
    const beforeB = await linkedAccounts(b.id);
    const res = await post('/app/settings/account', a.session, {
      intent: 'verify-email-confirm',
      code: '000000',
      ...naming(b),
    });
    // A has had no code sent to B's address, so there's nothing to confirm.
    expect(res.status).toBe(400);
    expect(await linkedAccounts(b.id)).toEqual(beforeB);
    const afterB = await prisma.user.findUniqueOrThrow({ where: { id: b.id } });
    expect(afterB.primary_email).toBeNull();
  });

  test('making an address primary or removing it acts on the signed-in user’s addresses only', async () => {
    const c = await persona();
    const d = await persona();
    // D has a confirmed second address beside their primary one.
    const second = `e2e-second-${uuidv7()}@example.com`;
    for (const [email, pending] of [
      [d.email, false],
      [second, false],
    ] as const) {
      await prisma.userLinkedAccount.create({
        data: {
          id: uuidv7(),
          date_created: now(),
          date_linked: now(),
          provider: 'email',
          idAtProvider: email,
          email,
          pending,
          user_id: d.id,
        },
      });
    }
    const before = await linkedAccounts(d.id);
    const primaryBefore = (await prisma.user.findUniqueOrThrow({ where: { id: d.id } }))
      .primary_email;

    for (const intent of ['email-make-primary', 'email-remove']) {
      const res = await post('/app/settings/account', c.session, {
        intent,
        ...naming(d),
        email: second,
      });
      // The address isn't on C's account, so there's nothing for C to change.
      expect(res.status).toBe(400);
    }
    expect(await linkedAccounts(d.id)).toEqual(before);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: d.id } })).primary_email).toBe(
      primaryBefore,
    );
  });

  test('My Account shows the signed-in user, whatever the URL asks for', async () => {
    const res = await fetch(`${BASE}/app/settings/account?userId=${b.id}&id=${b.id}`, {
      redirect: 'manual',
      headers: { Authorization: `Bearer ${a.session}` },
    });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(a.email);
    expect(html).not.toContain(b.email);
    expect(html).not.toContain(b.id);
  });

  test('the username saved is the signed-in user’s, and no one can take another’s', async () => {
    const taken = `e2e-b-${Date.now()}`;
    await prisma.user.update({ where: { id: b.id }, data: { username: taken } });

    const own = `e2e-a-${Date.now()}`;
    const save = await post('/app/settings/account', a.session, {
      intent: 'profile',
      displayName: 'A',
      username: own,
      ...naming(b),
    });
    expect(save.status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: a.id } })).username).toBe(own);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: b.id } })).username).toBe(taken);

    // B's username, in any case, is refused, and A keeps theirs.
    for (const username of [taken, taken.toUpperCase()]) {
      const steal = await post('/app/settings/account', a.session, {
        intent: 'profile',
        displayName: 'A',
        username,
      });
      expect(steal.status).toBe(400);
    }
    expect((await prisma.user.findUniqueOrThrow({ where: { id: a.id } })).username).toBe(own);
  });

  test('the primary sign-in changed is the signed-in user’s', async () => {
    const c = await persona();
    const d = await persona();
    await linkTwoAccounts(c.id);
    await linkTwoAccounts(d.id);
    const res = await post('/app/settings/linked-accounts', c.session, {
      intent: 'make-primary',
      provider: 'firebase',
      ...naming(d),
    });
    expect(res.status).toBe(200);
    const primary = async (id: string) =>
      (await prisma.user.findUniqueOrThrow({ where: { id } })).primaryProvider;
    expect(await primary(c.id)).toBe('firebase');
    expect(await primary(d.id)).toBe('orcid');
  });

  test('removing a photo removes the signed-in user’s only', async () => {
    const photo = `users/${b.id}/profile/d41d8cd98f00b204e9800998ecf8427e/photo.webp`;
    const photoOriginal = `users/${b.id}/profile/0cc175b9c0f1b6a831c399e269772661/original.webp`;
    const photoFraming = { zoom: 1.5, x: 0.1, y: -0.2, background: null };
    const profile = { photo, photoOriginal, photoFraming };
    await prisma.user.update({ where: { id: b.id }, data: { data: { profile } } });
    const res = await post('/app/settings/account-photo', a.session, {
      intent: 'photo.remove',
      ...naming(b),
    });
    expect(res.status).toBe(200);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: b.id } });
    expect(after.data).toEqual({ profile });
  });
});
