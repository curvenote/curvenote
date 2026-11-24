/* eslint-disable import/no-extraneous-dependencies */
/**
 * POST /v1/jobs/:jobId/token: route wiring only. The action hands the request, the
 * URL's job id and the registered extension jobs to `renewJobTokenForRequest`, whose rules are
 * tested with real tokens in packages/scms-server/tests/jobs/renewJobTokenRoute.test.ts.
 * The loader is a 405.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const renewJobTokenForRequest = vi.fn();
const extensionJobs = [{ jobType: 'TEST_EXTENSION_JOB' }];

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    renewJobTokenForRequest,
    registerExtensionJobs: vi.fn(() => extensionJobs),
  };
});

vi.mock('../../extensions/server', () => ({ extensions: [] }));

const { loader, action } = await import('./v1.jobs.$jobId.token');

function args(method: string, jobId = 'job-1') {
  return {
    params: { jobId },
    request: new Request(`http://localhost/v1/jobs/${jobId}/token`, { method }),
  } as never;
}

describe('POST /v1/jobs/:jobId/token', () => {
  beforeEach(() => {
    renewJobTokenForRequest.mockReset();
  });

  it("calls renewJobTokenForRequest with the request, the URL's id and the extension jobs", async () => {
    const response = Response.json({ token: 't', expires_at: 1 });
    renewJobTokenForRequest.mockResolvedValue(response);
    const a = args('POST') as any;
    expect(await action(a)).toBe(response);
    expect(renewJobTokenForRequest).toHaveBeenCalledWith(a.request, 'job-1', extensionJobs);
  });

  it('passes a refusal through', async () => {
    renewJobTokenForRequest.mockRejectedValue(new Response(null, { status: 401 }));
    await expect(action(args('POST') as any)).rejects.toMatchObject({ status: 401 });
  });

  it('only POST renews: another method is 405 and renews nothing', async () => {
    await expect(action(args('PUT') as any)).rejects.toMatchObject({ status: 405 });
    expect(renewJobTokenForRequest).not.toHaveBeenCalled();
  });

  it('the loader is 405', async () => {
    await expect(Promise.resolve().then(() => loader())).rejects.toMatchObject({ status: 405 });
    expect(renewJobTokenForRequest).not.toHaveBeenCalled();
  });
});
