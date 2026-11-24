/* eslint-disable import/no-extraneous-dependencies */
/**
 * A work version's `cdn_key` is lower-cased when it is attached, so an upper-case copy of a UUID
 * is checked, and stored, as the same key. The access rule itself (`assertCanAttachCdnKey`) is
 * mocked here and proven in commitAccess.test.ts.
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';

const assertCanAttachCdnKey = vi.fn();
const workUpdate = vi.fn();

vi.mock('../../src/backend/uploads/commitAccess.server.js', () => ({ assertCanAttachCdnKey }));
vi.mock('../../src/backend/scopes.helpers.server.js', () => ({
  userHasWorkScope: vi.fn(() => true),
}));
vi.mock('../../src/backend/loaders/works/get.server.js', () => ({
  dbGetWorkForUser: vi.fn(async () => ({ id: 'work-1' })),
  dbGetUserWorkRoles: vi.fn(async () => []),
  getWorkFromSubmission: vi.fn(),
  formatWorkDTO: vi.fn((_ctx: unknown, _work: unknown, version: unknown) => version),
}));
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    $transaction: async (run: (tx: unknown) => unknown) =>
      run({
        work: {
          findUnique: async () => ({ doi: null, contains: [] }),
          update: async (args: { data: { versions: { create: unknown[] } } }) => {
            workUpdate(args);
            return { versions: args.data.versions.create };
          },
        },
        activity: { create: async () => ({}) },
      }),
  })),
}));

const { default: createVersion } =
  await import('../../src/backend/loaders/works/versions/create.server.js');

const KEY = '0190c3a4-0000-7000-8000-00000000000a';
const ctx = { user: { id: 'owner' } } as never;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('a new version’s cdn_key is lower-cased when attached', () => {
  test('an upper-case key is checked and stored in lower case', async () => {
    assertCanAttachCdnKey.mockResolvedValue(undefined);
    const dto = (await createVersion(ctx, 'work-1', {
      cdn: 'https://prv.scms.test/',
      cdn_key: KEY.toUpperCase(),
      title: 'v2',
      contains: ['files'],
    } as never)) as { cdn_key: string };
    expect(assertCanAttachCdnKey).toHaveBeenCalledWith(ctx, 'https://prv.scms.test/', KEY);
    expect(dto.cdn_key).toBe(KEY);
  });

  test('a refused key writes nothing', async () => {
    assertCanAttachCdnKey.mockRejectedValue(new Response(null, { status: 403 }));
    await expect(
      createVersion(ctx, 'work-1', {
        cdn: 'https://prv.scms.test/',
        cdn_key: KEY.toUpperCase(),
        contains: ['files'],
      } as never),
    ).rejects.toBeInstanceOf(Response);
    expect(workUpdate).not.toHaveBeenCalled();
  });
});
