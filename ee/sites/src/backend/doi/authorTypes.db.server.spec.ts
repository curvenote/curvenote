// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';
import { dbSaveAuthorTypes } from './authorTypes.db.server.js';

vi.mock('@curvenote/scms-server', () => ({}));

function fakePrisma() {
  return {
    siteDoiAuthor: { upsert: vi.fn((args: unknown) => args) },
    $transaction: vi.fn(async (operations: unknown[]) => operations),
  };
}

describe('dbSaveAuthorTypes', () => {
  test('saves each answer under the site and the name as written, in one transaction', async () => {
    const prisma = fakePrisma();

    await dbSaveAuthorTypes(prisma as any, 'site-a', [
      { name: 'n orth', type: 'ORGANIZATION' },
      { name: 'Sam Patel', type: 'PERSON' },
    ]);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    const [first, second] = prisma.siteDoiAuthor.upsert.mock.calls.map(([args]) => args);
    expect(first).toMatchObject({
      where: { site_id_name: { site_id: 'site-a', name: 'n orth' } },
      create: { site_id: 'site-a', name: 'n orth', normalized_name: 'north', type: 'ORGANIZATION' },
      update: { type: 'ORGANIZATION' },
    });
    expect(second).toMatchObject({
      create: { name: 'Sam Patel', normalized_name: 'sampatel', type: 'PERSON' },
    });
  });

  test('writes nothing when there are no answers', async () => {
    const prisma = fakePrisma();

    await dbSaveAuthorTypes(prisma as any, 'site-a', []);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
