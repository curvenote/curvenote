/* eslint-disable import/no-extraneous-dependencies */
/**
 * POST /v1/jobs/:jobId/token/exchange: route wiring only. The action hands the
 * request, the URL's job id, the app config and the registered extension jobs to
 * `handleTokenExchange`, whose rules are tested with real identity and job tokens in
 * packages/scms-server/tests/jobs/tokenExchange.test.ts. It never runs `withContext`:
 * a Google identity token is not an SCMS credential. The loader is a 405.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const handleTokenExchange = vi.fn();
const withContext = vi.fn();
const config = { api: { url: 'https://scms.test/v1' } };
const extensionJobs = [{ jobType: 'TEST_EXTENSION_JOB' }];

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    handleTokenExchange,
    withContext,
    getConfig: vi.fn(async () => config),
    registerExtensionJobs: vi.fn(() => extensionJobs),
  };
});

vi.mock('../../extensions/server', () => ({ extensions: [] }));

const { loader, action } = await import('./v1.jobs.$jobId.token.exchange');

function args(method: string, jobId = 'job-1') {
  return {
    params: { jobId },
    request: new Request(`http://localhost/v1/jobs/${jobId}/token/exchange`, { method }),
  } as never;
}

describe('POST /v1/jobs/:jobId/token/exchange', () => {
  beforeEach(() => {
    handleTokenExchange.mockReset();
    withContext.mockReset();
  });

  it('action passes request, params.jobId, config and extension jobs', async () => {
    const response = Response.json({ access_token: 't' });
    handleTokenExchange.mockResolvedValue(response);
    const a = args('POST') as any;
    expect(await action(a)).toBe(response);
    expect(handleTokenExchange).toHaveBeenCalledWith(a.request, 'job-1', {
      config,
      extensionJobs,
    });
    expect(withContext).not.toHaveBeenCalled();
  });

  it('passes every other method to the handler, which answers 405', async () => {
    handleTokenExchange.mockResolvedValue(new Response(null, { status: 405 }));
    const response = await action(args('PUT') as any);
    expect(response.status).toBe(405);
  });

  it('loader → 405', async () => {
    await expect(Promise.resolve().then(() => loader())).rejects.toMatchObject({ status: 405 });
    expect(handleTokenExchange).not.toHaveBeenCalled();
  });
});
