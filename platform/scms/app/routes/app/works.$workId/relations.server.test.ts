// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { dbGetWorkRelations, dbWorksVisibleToUser } = vi.hoisted(() => ({
  dbGetWorkRelations: vi.fn(),
  dbWorksVisibleToUser: vi.fn(),
}));

vi.mock('@curvenote/scms-server', () => ({ works: { dbGetWorkRelations, dbWorksVisibleToUser } }));

import { loadWorkRelationsForTimeline } from './relations.server';

const relation = (id: string, otherWorkId: string | null) => ({
  id,
  other: { workId: otherWorkId, identifier: otherWorkId ? null : '10.1/x' },
});
const user = { id: 'u_1' };
const ctx = { user } as never;

describe('loadWorkRelationsForTimeline', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    dbGetWorkRelations.mockResolvedValue([
      relation('r_visible', 'w_public'),
      relation('r_hidden', 'w_private'),
      relation('r_external', null),
    ]);
  });

  it('shows an edge only when the viewer can see the works at both ends', async () => {
    dbWorksVisibleToUser.mockResolvedValue(
      new Map([
        ['w_1', 'read'],
        ['w_public', 'published'],
      ]),
    );

    const rows = await loadWorkRelationsForTimeline(ctx, 'w_1');

    expect(dbWorksVisibleToUser).toHaveBeenCalledWith(user, ['w_1', 'w_public', 'w_private']);
    expect(rows.map((r) => r.id)).toEqual(['r_visible', 'r_external']);
    // A work seen only because it is published doesn't open in the app.
    expect(rows.map((r) => r.other.canOpen)).toEqual([false, false]);
  });

  it('opens the other work in the app when the viewer can read it', async () => {
    dbWorksVisibleToUser.mockResolvedValue(
      new Map([
        ['w_1', 'read'],
        ['w_public', 'read'],
      ]),
    );

    const rows = await loadWorkRelationsForTimeline(ctx, 'w_1');

    expect(rows[0].other.canOpen).toBe(true);
  });

  it('shows nothing when the viewer can’t see this work', async () => {
    dbWorksVisibleToUser.mockResolvedValue(new Map([['w_public', 'published']]));

    await expect(loadWorkRelationsForTimeline(ctx, 'w_1')).resolves.toEqual([]);
  });
});
