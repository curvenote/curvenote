// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import { dbCountSiteLiveRegistrations } from './db.server.js';

describe('dbCountSiteLiveRegistrations', () => {
  it('counts the Site registrations that are registered or being registered', async () => {
    const count = vi.fn().mockResolvedValue(3);
    const client = { doiRegistration: { count } } as unknown as Parameters<
      typeof dbCountSiteLiveRegistrations
    >[0];

    expect(await dbCountSiteLiveRegistrations(client, 'site-1')).toBe(3);
    expect(count).toHaveBeenCalledWith({
      where: { site_id: 'site-1', status: { in: ['REGISTERED', 'SUBMITTING'] } },
    });
  });
});
