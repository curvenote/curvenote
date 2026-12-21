/* eslint-disable import/no-extraneous-dependencies */
/**
 * Check runs sent to the browser never carry `notify_secret_hash`, the stored hash of a
 * run's notify capability.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const findMany = vi.hoisted(() => vi.fn());

vi.mock('@curvenote/scms-server', () => ({
  getPrismaClient: async () => ({ checkServiceRun: { findMany } }),
  sites: {},
}));

import { dbGetCheckServiceRunsByWorkVersionIds } from './db.server';

describe('dbGetCheckServiceRunsByWorkVersionIds', () => {
  beforeEach(() => {
    findMany.mockReset();
    findMany.mockResolvedValue([
      {
        id: 'run-1',
        kind: 'test-check',
        date_created: '2026-11-14T00:00:00.000Z',
        date_modified: '2026-11-14T00:00:00.000Z',
        data: {},
        status: 'healthy',
        work_version_id: 'wv-1',
        created_by_id: 'user-1',
        retried: false,
        successor_id: null,
        notify_secret_hash: 'a'.repeat(64),
      },
    ]);
  });

  it('does not select notify_secret_hash', async () => {
    await dbGetCheckServiceRunsByWorkVersionIds(['wv-1']);
    expect(findMany).toHaveBeenCalledOnce();
    const { select } = findMany.mock.calls[0][0];
    expect(select).toBeDefined();
    expect(select).not.toHaveProperty('notify_secret_hash');
  });

  it('does not return notify_secret_hash even when the row has one', async () => {
    const runs = await dbGetCheckServiceRunsByWorkVersionIds(['wv-1']);
    expect(runs['wv-1']).toHaveLength(1);
    expect(runs['wv-1'][0]).not.toHaveProperty('notify_secret_hash');
    expect(JSON.stringify(runs)).not.toContain('a'.repeat(64));
  });

  it('leaves out the runs of check kinds the user may not see', async () => {
    await dbGetCheckServiceRunsByWorkVersionIds(['wv-1'], { excludeKinds: ['example-gated'] });
    expect(findMany.mock.calls[0][0].where).toEqual({
      work_version_id: { in: ['wv-1'] },
      kind: { notIn: ['example-gated'] },
    });
  });

  it('filters no kinds when there are none to leave out', async () => {
    await dbGetCheckServiceRunsByWorkVersionIds(['wv-1'], { excludeKinds: [] });
    expect(findMany.mock.calls[0][0].where).toEqual({ work_version_id: { in: ['wv-1'] } });
  });
});
