// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { dbCreateDomain, dbDeleteDomain, dbSetDefaultDomain } = vi.hoisted(() => ({
  dbCreateDomain: vi.fn(),
  dbDeleteDomain: vi.fn(),
  dbSetDefaultDomain: vi.fn(),
}));

vi.mock('@curvenote/scms-server', () => ({
  withAppSiteContext: vi.fn(async (args: { request: Request }) => ({
    site: { id: 'site-a', name: 'site-a' },
    request: args.request,
  })),
  validateFormData: vi.fn(),
  withValidFormData: vi.fn(async (_schema, formData: FormData, callback) =>
    callback(Object.fromEntries(formData)),
  ),
}));

vi.mock('./db.server.js', () => ({
  dbCreateDomain,
  dbDeleteDomain,
  dbSetDefaultDomain,
  dbGetDomains: vi.fn(),
}));

vi.mock('./redirects.server.js', () => ({ $actionUpdateRedirects: vi.fn() }));

import { action } from './route.js';

function post(fields: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  return action({
    request: new Request('http://localhost/app/sites/site-a/domains', {
      method: 'POST',
      body: formData,
    }),
    params: { siteName: 'site-a' },
  } as never);
}

const DOMAIN_ID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

describe('domains action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('adds a domain to the site in the URL, whatever site the form names', async () => {
    const result = await post({
      intent: 'create',
      hostname: 'journal.example.org',
      site_name: 'site-b',
      is_default: 'true',
    });

    expect(result).toMatchObject({ success: 'Domain created successfully' });
    expect(dbCreateDomain).toHaveBeenCalledWith('site-a', 'journal.example.org', true);
  });

  it("refuses to delete another site's domain", async () => {
    dbDeleteDomain.mockResolvedValue(false);

    const result = await post({ intent: 'delete', domainId: DOMAIN_ID });

    expect(dbDeleteDomain).toHaveBeenCalledWith('site-a', DOMAIN_ID);
    expect(result).toMatchObject({ init: { status: 404 }, data: { error: 'Domain not found' } });
  });

  it("refuses to make another site's domain the default", async () => {
    dbSetDefaultDomain.mockResolvedValue(false);

    const result = await post({ intent: 'set-default', domainId: DOMAIN_ID });

    expect(dbSetDefaultDomain).toHaveBeenCalledWith('site-a', DOMAIN_ID);
    expect(result).toMatchObject({ init: { status: 404 }, data: { error: 'Domain not found' } });
  });

  it("deletes one of the site's own domains", async () => {
    dbDeleteDomain.mockResolvedValue(true);

    const result = await post({ intent: 'delete', domainId: DOMAIN_ID });

    expect(result).toMatchObject({ success: 'Domain deleted successfully' });
  });
});
