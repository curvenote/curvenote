// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteContext } from '@curvenote/scms-server';
import { getPrismaClient, userHasScope } from '@curvenote/scms-server';
import { actionUpdateSiteSettings } from './actionHelper.server.js';

// Mock the server package outright, as doiFlag.server.spec.ts does. withValidFormData is
// reduced to "parse, then run".
vi.mock('@curvenote/scms-server', () => ({
  getPrismaClient: vi.fn(),
  userHasScope: vi.fn(),
  safeSiteMetadataUpdate: vi.fn(),
  withValidFormData: vi.fn(async (schema: any, formData: FormData, fn: any) =>
    fn(schema.parse(formData)),
  ),
}));
vi.mock('../../backend/doi/sitePrivacy.server.js', () => ({
  refuseMakingSitePrivate: vi.fn(async () => null),
}));

const ctx = {
  site: { id: 'site-a', name: 'science', private: false },
  user: { id: 'user-1' },
} as unknown as SiteContext;

function form(computeEnabled: boolean) {
  const formData = new FormData();
  formData.append('title', 'Science');
  if (computeEnabled) formData.append('computeEnabled', 'computeEnabled');
  return formData;
}

describe('actionUpdateSiteSettings: Compute', () => {
  let site: { findUnique: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.clearAllMocks();
    site = { findUnique: vi.fn(), update: vi.fn() };
    vi.mocked(getPrismaClient).mockResolvedValue({ site } as never);
  });

  it('lets a system admin switch Compute on', async () => {
    vi.mocked(userHasScope).mockReturnValue(true);
    site.findUnique.mockResolvedValue({ data: {} });
    await actionUpdateSiteSettings(ctx, form(true));
    expect(site.update.mock.calls[0][0].data.data).toMatchObject({ computeEnabled: true });
  });

  it('keeps the stored value when anyone else saves, whatever they send', async () => {
    vi.mocked(userHasScope).mockReturnValue(false);
    site.findUnique.mockResolvedValue({ data: { computeEnabled: true } });
    await actionUpdateSiteSettings(ctx, form(false));
    expect(site.update.mock.calls[0][0].data.data.computeEnabled).toBe(true);

    site.findUnique.mockResolvedValue({ data: {} });
    await actionUpdateSiteSettings(ctx, form(true));
    expect(site.update.mock.calls[1][0].data.data).not.toHaveProperty('computeEnabled');
  });
});
