// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { refuseMakingSitePrivate } from './sitePrivacy.server.js';
import { DOI_ERRORS } from './errors.js';

const count = vi.fn();
const client = { doiRegistration: { count } } as unknown as Parameters<
  typeof refuseMakingSitePrivate
>[0];
const makingPublicSitePrivate = {
  siteId: 'site-1',
  wasPrivate: false,
  makePrivate: true,
  canOverrideDoiLock: false,
};

describe('refuseMakingSitePrivate', () => {
  beforeEach(() => {
    count.mockReset();
  });

  it('refuses making a Site private while it has DOIs registered or being registered', async () => {
    count.mockResolvedValue(1);

    expect(await refuseMakingSitePrivate(client, makingPublicSitePrivate)).toBe(
      DOI_ERRORS.privateSiteHasRegistrations,
    );
    expect(count).toHaveBeenCalledWith({
      where: { site_id: 'site-1', status: { in: ['REGISTERED', 'SUBMITTING'] } },
    });
  });

  it('lets a system admin do it', async () => {
    count.mockResolvedValue(1);

    expect(
      await refuseMakingSitePrivate(client, {
        ...makingPublicSitePrivate,
        canOverrideDoiLock: true,
      }),
    ).toBeNull();
  });

  it('allows it when the Site has no live DOIs', async () => {
    count.mockResolvedValue(0);

    expect(await refuseMakingSitePrivate(client, makingPublicSitePrivate)).toBeNull();
  });

  it('looks nothing up when the Site stays as it was', async () => {
    expect(
      await refuseMakingSitePrivate(client, { ...makingPublicSitePrivate, wasPrivate: true }),
    ).toBeNull();
    expect(
      await refuseMakingSitePrivate(client, { ...makingPublicSitePrivate, makePrivate: false }),
    ).toBeNull();
    expect(count).not.toHaveBeenCalled();
  });
});
