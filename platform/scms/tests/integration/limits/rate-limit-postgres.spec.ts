/* eslint-disable import/no-extraneous-dependencies */
/**
 * Against the real test database (runs in `E2E · scms` after `prisma migrate deploy`):
 * the rate limit counter table is UNLOGGED, the store's single-statement upsert counts atomically
 * across connections (20 concurrent hits on one key and window get 1 to 20, each once), and the
 * cleanup deletes only expired rows.
 */
import { afterAll, describe, expect, test, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { getPrismaClient, postgresRateLimitStore } from '@curvenote/scms-server';

const prefix = `spec-${randomUUID()}`;
const key = (name: string) => `${prefix}:${name}`;

afterAll(async () => {
  const prisma = await getPrismaClient();
  await prisma.$executeRaw`DELETE FROM "RateLimitCounter" WHERE "key" LIKE ${`${prefix}:%`}`;
});

describe('RateLimitCounter in Postgres', () => {
  test('the table is UNLOGGED', async () => {
    const prisma = await getPrismaClient();
    const rows = await prisma.$queryRaw<{ relpersistence: string }[]>`
      SELECT relpersistence::text AS relpersistence FROM pg_class WHERE relname = 'RateLimitCounter'`;
    expect(rows).toEqual([{ relpersistence: 'u' }]);
  });

  test('two hits on the same key and window return 1 then 2', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const store = postgresRateLimitStore();
    expect(await store.hit(key('pair'), 1_800_000_000, 60)).toBe(1);
    expect(await store.hit(key('pair'), 1_800_000_000, 60)).toBe(2);
    expect(await store.hit(key('pair'), 1_800_000_060, 60)).toBe(1);
    vi.restoreAllMocks();
  });

  test('20 concurrent hits return 1..20 with no duplicate', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const store = postgresRateLimitStore();
    const counts = await Promise.all(
      Array.from({ length: 20 }, () => store.hit(key('burst'), 1_800_000_000, 60)),
    );
    expect([...counts].sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    vi.restoreAllMocks();
  });

  test('cleanup deletes only expired rows', async () => {
    const prisma = await getPrismaClient();
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const store = postgresRateLimitStore();
    // Expires at 1_000 + 120 = 1_120: expired for a hit in the window starting at 2_000
    await store.hit(key('old'), 1_000, 60);
    // Expires at 2_000 + 120: live
    await store.hit(key('live'), 2_000, 60);
    random.mockReturnValue(0.001);
    await store.hit(key('trigger'), 2_000, 60);
    const left = await prisma.$queryRaw<{ key: string }[]>`
      SELECT "key" FROM "RateLimitCounter" WHERE "key" LIKE ${`${prefix}:%`} ORDER BY "key"`;
    expect(left.map((row) => row.key)).toEqual(
      expect.arrayContaining([key('live'), key('trigger')]),
    );
    expect(left.map((row) => row.key)).not.toContain(key('old'));
    vi.restoreAllMocks();
  });
});
