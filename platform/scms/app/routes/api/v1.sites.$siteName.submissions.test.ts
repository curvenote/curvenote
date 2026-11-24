/* eslint-disable import/no-extraneous-dependencies */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Workflow } from '@curvenote/scms-core';
import { SIMPLE_PUBLIC_WORKFLOW } from '@curvenote/scms-core';

const PMC_LIKE_WORKFLOW = {
  ...SIMPLE_PUBLIC_WORKFLOW,
  name: 'PMC_LIKE',
  states: {
    DRAFT: SIMPLE_PUBLIC_WORKFLOW.states.DRAFT,
    PENDING: SIMPLE_PUBLIC_WORKFLOW.states.PENDING,
  },
} as Workflow;

let requestBody: Record<string, unknown> = {};
let collectionWorkflow = 'SIMPLE';

const create = vi.fn(async () => ({ id: 'sub-1' }));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    withSecureSiteContext: vi.fn(async () => ({
      site: { name: 'lab-site', external: false },
      user: { id: 'user-1', system_role: null, site_roles: [], work_roles: [], roles: [] },
      $config: { app: { extensions: {} } },
    })),
    findWorkByVersion: vi.fn(async () => ({ id: 'work-1' })),
    dbGetUserWorkRoles: vi.fn(async () => [
      { id: 'wu-1', work_id: 'work-1', user_id: 'user-1', role: 'OWNER' },
    ]),
    ensureJsonBodyFromMethod: vi.fn(async () => requestBody),
    sites: {
      collections: {
        get: vi.fn(async () => ({
          id: 'col-1',
          slug: 'articles',
          open: true,
          workflow: collectionWorkflow,
          content: {},
          kinds: [{ id: 'kind-1', default: true }],
        })),
      },
      kinds: { get: vi.fn(async () => ({ id: 'kind-1' })) },
      submissions: { create },
    },
  };
});

vi.mock('../../extensions/server', () => ({
  extensions: [{ id: 'pmc-like', getWorkflows: () => ({ workflows: [PMC_LIKE_WORKFLOW] }) }],
}));

const { action } = await import('./v1.sites.$siteName.submissions');

function post() {
  const request = new Request('http://localhost/v1/sites/lab-site/submissions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  });
  return action({ request, params: { siteName: 'lab-site' }, context: {} } as any);
}

describe('POST /v1/sites/:siteName/submissions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requestBody = { work_version_id: '01a17d67-8df8-7c9d-b627-64665848acc5' };
  });

  it('refuses a draft with 400 when the workflow has no INCOMPLETE state, and writes nothing', async () => {
    collectionWorkflow = 'PMC_LIKE';
    requestBody.draft = true;
    await expect(post()).rejects.toMatchObject({ status: 400 });
    expect(create).not.toHaveBeenCalled();
  });

  it('accepts a submission that is not a draft on that workflow', async () => {
    collectionWorkflow = 'PMC_LIKE';
    const response = await post();
    expect(response.status).toBe(201);
    expect(create).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      requestBody.work_version_id,
      'kind-1',
      false,
      undefined,
      'col-1',
      undefined,
      undefined,
    );
  });

  it('passes the body job_id to create, where the job link is checked before it is written', async () => {
    collectionWorkflow = 'SIMPLE';
    requestBody.job_id = '01a17d67-8df8-7c9d-b627-64665848acc6';
    const response = await post();
    expect(response.status).toBe(201);
    expect(create).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      requestBody.work_version_id,
      'kind-1',
      false,
      requestBody.job_id,
      'col-1',
      undefined,
      undefined,
    );
  });

  it('a refused job link is 403, not turned into a 422', async () => {
    collectionWorkflow = 'SIMPLE';
    requestBody.job_id = '01a17d67-8df8-7c9d-b627-64665848acc6';
    create.mockRejectedValueOnce(new Response(null, { status: 403, statusText: 'Forbidden' }));
    await expect(post()).rejects.toMatchObject({ status: 403 });
  });

  it('accepts a draft where the workflow has INCOMPLETE', async () => {
    collectionWorkflow = 'SIMPLE';
    requestBody.draft = true;
    const response = await post();
    expect(response.status).toBe(201);
    expect(create).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      requestBody.work_version_id,
      'kind-1',
      true,
      undefined,
      'col-1',
      undefined,
      undefined,
    );
  });
});
