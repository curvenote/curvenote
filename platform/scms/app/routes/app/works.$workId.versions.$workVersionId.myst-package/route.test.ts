/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoaderFunctionArgs } from 'react-router';

const { dbGetWorkVersionCdn, withAppWorkContext, signCdnHost, getConfig } = vi.hoisted(() => ({
  dbGetWorkVersionCdn: vi.fn(),
  withAppWorkContext: vi.fn(),
  signCdnHost: vi.fn(),
  getConfig: vi.fn(),
}));

vi.mock('./db.server', () => ({ dbGetWorkVersionCdn }));
vi.mock('@curvenote/scms-server', () => ({ withAppWorkContext, signCdnHost }));
vi.mock('@curvenote/cdn', () => ({ getConfig }));

import { loader } from './route';

const args = {
  params: { workId: 'wrk_fgfr', workVersionId: 'wv_1' },
  request: new Request('http://localhost/app/works/wrk_fgfr/versions/wv_1/myst-package'),
} as unknown as LoaderFunctionArgs;

const mystVersion = { cdn: 'https://prv.curvenote.com/', cdn_key: 'abc.123', contains: ['myst'] };

async function statusOfThrown(promise: Promise<unknown>) {
  const thrown = await promise.then(
    () => null,
    (error: { status?: number; init?: { status?: number } }) => error,
  );
  return thrown?.status ?? thrown?.init?.status;
}

describe('myst-package loader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withAppWorkContext.mockResolvedValue({ work: { id: 'wrk_fgfr' } });
    signCdnHost.mockImplementation((_ctx, host) => ({ ...host, query: 'Signature=x' }));
  });

  it('answers 404 for a version that is not part of the work', async () => {
    dbGetWorkVersionCdn.mockResolvedValue(null);
    expect(await statusOfThrown(loader(args))).toBe(404);
    expect(dbGetWorkVersionCdn).toHaveBeenCalledWith('wrk_fgfr', 'wv_1');
  });

  it('answers 404 for a version that holds no MyST package', async () => {
    dbGetWorkVersionCdn.mockResolvedValue({ ...mystVersion, contains: ['meca'] });
    expect(await statusOfThrown(loader(args))).toBe(404);
  });

  it('answers 404 for a MyST version with no CDN location', async () => {
    dbGetWorkVersionCdn.mockResolvedValue({ cdn: null, cdn_key: null, contains: [] });
    expect(await statusOfThrown(loader(args))).toBe(404);
  });

  it('reads config.json through the signed location and returns the outline', async () => {
    dbGetWorkVersionCdn.mockResolvedValue(mystVersion);
    getConfig.mockResolvedValue({ projects: [{ pages: [{ title: 'Methods', level: 1 }] }] });
    const result = (await loader(args)) as { data: unknown };
    expect(getConfig).toHaveBeenCalledWith({
      cdn: 'https://prv.curvenote.com/',
      key: 'abc.123',
      query: 'Signature=x',
    });
    expect(result.data).toEqual({ pages: [{ title: 'Methods', level: 1 }], files: [] });
  });

  it('returns a 502 body instead of throwing when the CDN fails', async () => {
    dbGetWorkVersionCdn.mockResolvedValue(mystVersion);
    getConfig.mockRejectedValue(new Error('CDN down'));
    const result = (await loader(args)) as { data: unknown; init: { status: number } };
    expect(result.init.status).toBe(502);
    expect(result.data).toHaveProperty('error');
  });
});
