// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma, userHasWorkScope } = vi.hoisted(() => ({
  prisma: { workVersion: { findMany: vi.fn() } },
  userHasWorkScope: vi.fn(),
}));

vi.mock('../../prisma.server.js', () => ({ getPrismaClient: async () => prisma }));
vi.mock('../../scopes.helpers.server.js', () => ({ userHasWorkScope }));

import { dbWorksVisibleToUser } from './visibility.server.js';

describe('dbWorksVisibleToUser', () => {
  beforeEach(() => vi.resetAllMocks());

  it('sees works the viewer can read, and works published on a public site', async () => {
    userHasWorkScope.mockImplementation((_viewer, _scope, id) => id === 'w_mine');
    prisma.workVersion.findMany.mockResolvedValue([{ work_id: 'w_published' }]);

    const visible = await dbWorksVisibleToUser(undefined, ['w_mine', 'w_published', 'w_private']);

    expect(Object.fromEntries(visible)).toEqual({ w_mine: 'read', w_published: 'published' });
    expect(prisma.workVersion.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          work_id: { in: ['w_published', 'w_private'] },
          submissionVersions: {
            some: {
              status: 'PUBLISHED',
              submission: { site: { private: false, external: false } },
            },
          },
        },
      }),
    );
  });

  it('skips the query when every work is readable', async () => {
    userHasWorkScope.mockReturnValue(true);

    await expect(dbWorksVisibleToUser(undefined, ['w_1'])).resolves.toEqual(
      new Map([['w_1', 'read']]),
    );
    expect(prisma.workVersion.findMany).not.toHaveBeenCalled();
  });
});
