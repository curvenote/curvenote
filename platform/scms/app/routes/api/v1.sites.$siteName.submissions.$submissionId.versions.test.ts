/* eslint-disable import/no-extraneous-dependencies */
/**
 * POST /v1/sites/:siteName/submissions/:submissionId/versions: the body's
 * `job_id` goes to `sites.submissions.versions.create`, which links it to the new version only
 * when the caller started the job and it is a CLI job, and otherwise refuses with 403 before
 * writing. The loader is mocked here, so these tests prove the route's wiring: the job id is passed
 * through, and the loader's 403 is the response. The check itself is proven with real tokens in
 * packages/scms-server/tests/jobs/jobLink.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const withScopedSubmissionContext = vi.fn();
const dbGetWorkVersion = vi.fn();
const createVersion = vi.fn();
let requestBody: Record<string, unknown> = {};

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    withScopedSubmissionContext,
    ensureJsonBodyFromMethod: vi.fn(async () => requestBody),
    works: { ...actual.works, versions: { ...actual.works?.versions, dbGetWorkVersion } },
    sites: {
      ...actual.sites,
      submissions: {
        ...actual.sites?.submissions,
        versions: { ...actual.sites?.submissions?.versions, create: createVersion },
      },
    },
  };
});

vi.mock('../../extensions/server', () => ({ extensions: [] }));

const { action } = await import('./v1.sites.$siteName.submissions.$submissionId.versions');

const WORK_VERSION_ID = '0190c3a4-0000-7000-8000-000000000002';
const JOB_ID = '0190c3a4-0000-7000-8000-0000000000aa';

function post() {
  const request = new Request('http://localhost/v1/sites/site-1/submissions/sub-1/versions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  });
  return action({
    request,
    params: { siteName: 'site-1', submissionId: 'sub-1' },
    context: {},
  } as never);
}

describe('POST /v1/sites/:siteName/submissions/:submissionId/versions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withScopedSubmissionContext.mockResolvedValue({
      site: { name: 'site-1', external: false },
      user: { id: 'user-1' },
      work: { id: 'work-1' },
      submission: { id: 'sub-1' },
    });
    dbGetWorkVersion.mockResolvedValue({ id: WORK_VERSION_ID });
    createVersion.mockResolvedValue({ id: 'sv-2' });
    requestBody = { work_version_id: WORK_VERSION_ID };
  });

  it('passes the body job_id to versions.create (the CLI links its CLI_CHECK job)', async () => {
    requestBody.job_id = JOB_ID;
    const response = await post();
    expect(response.status).toBe(201);
    expect(createVersion).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'sub-1',
      WORK_VERSION_ID,
      JOB_ID,
      undefined,
      undefined,
    );
  });

  it('a refused job link is 403', async () => {
    requestBody.job_id = JOB_ID;
    createVersion.mockRejectedValue(new Response(null, { status: 403, statusText: 'Forbidden' }));
    await expect(post()).rejects.toMatchObject({ status: 403 });
  });

  it('no job_id: undefined is passed and nothing is linked', async () => {
    const response = await post();
    expect(response.status).toBe(201);
    expect(createVersion.mock.calls[0][4]).toBeUndefined();
  });
});
