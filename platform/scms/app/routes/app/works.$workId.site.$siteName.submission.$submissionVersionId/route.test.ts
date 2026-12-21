/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsCore from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';

const {
  getSubmissionForWorkAndSite,
  getSubmissionVersionsForWorkAndSite,
  getSubmissionVersion,
  getSubmissionActivities,
  withSecureWorkContext,
  findManyDomains,
} = vi.hoisted(() => ({
  getSubmissionForWorkAndSite: vi.fn(),
  getSubmissionVersionsForWorkAndSite: vi.fn(),
  getSubmissionVersion: vi.fn(),
  getSubmissionActivities: vi.fn(),
  withSecureWorkContext: vi.fn(),
  findManyDomains: vi.fn(),
}));

vi.mock('./db.server', () => ({
  getSubmissionForWorkAndSite,
  getSubmissionVersionsForWorkAndSite,
  getSubmissionVersion,
  getSubmissionActivities,
}));
vi.mock('./draft.server', () => ({
  loadDraft: vi.fn(async () => null),
  draftAction: vi.fn(),
}));
vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsServer>();
  return {
    getPrimaryDomain: actual.getPrimaryDomain,
    withSecureWorkContext,
    getPrismaClient: vi.fn(async () => ({ domain: { findMany: findManyDomains } })),
  };
});
vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsCore>();
  return {
    ...actual,
    getWorkflow: vi.fn(() => actual.SIMPLE_PUBLIC_WORKFLOW),
    registerExtensionWorkflows: vi.fn(() => ({})),
  };
});
vi.mock('../../../extensions/client', () => ({ extensions: [] }));
vi.mock('../../../extensions/server', () => ({ extensions: [] }));

import { action, handle, loader } from './route';
import { draftAction } from './draft.server';

const site = { id: 'site_nl', name: 'neuro-letters', title: 'Neuro Letters', metadata: {} };
const submission = {
  id: 'sub_1',
  site,
  collection: { workflow: 'SIMPLE' },
  kind: { name: 'Research article' },
  slugs: [],
  doi: null,
};
const visible = {
  id: '81c21111-1111-4111-8111-111111111111',
  status: 'PENDING',
  date_created: '2026-10-07T20:12:00.000Z',
  work_version_id: 'wv_v3',
  work_version: { work_id: '4f2a1111-1111-4111-8111-111111111111', doi: null, work: { doi: null } },
  submission,
};

function callLoader(submissionVersionId: string) {
  return loader({
    request: new Request(
      `http://localhost/app/works/4f2a1111-1111-4111-8111-111111111111/site/neuro-letters/submission/${submissionVersionId}`,
    ),
    params: {
      workId: '4f2a1111-1111-4111-8111-111111111111',
      siteName: 'neuro-letters',
      submissionVersionId,
    },
  } as never);
}

describe('submission page loader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withSecureWorkContext.mockResolvedValue({
      $config: {},
      workDTO: { title: 'FGFR2/3 inhibitors' },
    });
    getSubmissionForWorkAndSite.mockResolvedValue(submission);
    getSubmissionVersionsForWorkAndSite.mockResolvedValue([visible]);
    getSubmissionActivities.mockResolvedValue([]);
    findManyDomains.mockResolvedValue([]);
  });

  it('redirects a request for a draft version to the latest version the author can see', async () => {
    getSubmissionVersion.mockResolvedValue({
      ...visible,
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      status: 'DRAFT',
    });

    const response = await callLoader('dddddddd-dddd-4ddd-8ddd-dddddddddddd').catch(
      (thrown: unknown) => thrown,
    );

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).headers.get('Location')).toBe(
      '/app/works/4f2a1111-1111-4111-8111-111111111111/site/neuro-letters/submission/81c21111-1111-4111-8111-111111111111',
    );
  });

  it('describes the version being viewed and loads the activity of its submission', async () => {
    getSubmissionVersion.mockResolvedValue(visible);

    const data = await callLoader('81c21111-1111-4111-8111-111111111111');

    expect(data).toMatchObject({
      mode: 'submission',
      viewingVersion: { id: '81c21111-1111-4111-8111-111111111111' },
    });
    expect(getSubmissionActivities).toHaveBeenCalledWith('sub_1');
  });

  it('names the site by its first domain when none is marked as the default', async () => {
    getSubmissionVersion.mockResolvedValue(visible);
    findManyDomains.mockResolvedValue([{ hostname: 'explore.curve.space', default: false }]);

    const data = await callLoader('81c21111-1111-4111-8111-111111111111');

    expect(data.defaultDomain).toBe('explore.curve.space');
  });
});

describe('submission page action', () => {
  it('hands the draft action the step in the address and the posted form', async () => {
    withSecureWorkContext.mockResolvedValue({ $config: {} });
    const body = new FormData();
    body.set('intent', 'next');

    await action({
      request: new Request(
        'http://localhost/app/works/4f2a1111-1111-4111-8111-111111111111/site/neuro-letters/submission/81c21111-1111-4111-8111-111111111111?step=2',
        { method: 'POST', body },
      ),
      params: {
        workId: '4f2a1111-1111-4111-8111-111111111111',
        siteName: 'neuro-letters',
        submissionVersionId: '81c21111-1111-4111-8111-111111111111',
      },
    } as never);

    const [, params, search, form] = vi.mocked(draftAction).mock.calls[0];
    expect(params).toEqual({
      workId: '4f2a1111-1111-4111-8111-111111111111',
      siteName: 'neuro-letters',
      submissionVersionId: '81c21111-1111-4111-8111-111111111111',
    });
    expect(search.get('step')).toBe('2');
    expect(form.get('intent')).toBe('next');
  });
});

describe('submission page handle', () => {
  it('asks for the wide work content for a draft only', () => {
    expect(handle.wideWorkContent({ mode: 'draft' })).toBe(true);
    expect(handle.wideWorkContent({ mode: 'submission' })).toBe(false);
    expect(handle.wideWorkContent(undefined)).toBe(false);
  });
});
