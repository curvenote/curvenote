/* eslint-disable import/no-extraneous-dependencies */
/**
 * Unit tests for `PUT /v1/sites/:siteName/submissions/:submissionId/publish`.
 *
 * Covers method and scope guards, missing submission version handling, workflow published-state
 * selection (preferring `PUBLISHED` and falling back to the first published state), transition
 * checks, optional ISO date body parsing and validation, body-size 413 propagation,
 * and DTO response wiring.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { site, type Workflow } from '@curvenote/scms-core';

const withScopedSubmissionContext = vi.fn();
const dbGetWorkflowForSubmission = vi.fn();
const dbGetLatestSubmissionVersionFromSubmission = vi.fn();
const transitionSubmissionVersion = vi.fn();
const getSubmissionDto = vi.fn();
const mockExtensions = [{ id: 'test-ext' }];

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    withScopedSubmissionContext: (...args: unknown[]) => withScopedSubmissionContext(...args),
    dbGetWorkflowForSubmission: (...args: unknown[]) => dbGetWorkflowForSubmission(...args),
    sites: {
      ...actual.sites,
      submissions: {
        ...actual.sites?.submissions,
        get: (...args: unknown[]) => getSubmissionDto(...args),
        versions: {
          ...actual.sites?.submissions?.versions,
          dbGetLatestSubmissionVersionFromSubmission: (...args: unknown[]) =>
            dbGetLatestSubmissionVersionFromSubmission(...args),
          transition: (...args: unknown[]) => transitionSubmissionVersion(...args),
        },
      },
    },
  };
});

vi.mock('../../extensions/server', () => ({ extensions: mockExtensions }));

const { loader, action } = await import('./v1.sites.$siteName.submissions.$submissionId.publish');

function makeState(name: string, published: boolean) {
  return {
    name,
    label: name,
    visible: published,
    published,
    authorOnly: false,
    inbox: false,
    tags: [],
  };
}

function makeTransition(
  overrides: Partial<Workflow['transitions'][number]> = {},
): Workflow['transitions'][number] {
  return {
    version: 1,
    name: 'publish',
    sourceStateName: 'PENDING',
    targetStateName: 'PUBLISHED',
    labels: { button: 'Publish', confirmation: 'Publish?', success: 'Published' },
    userTriggered: true,
    help: '',
    requiredScopes: [],
    requiresJob: false,
    ...overrides,
  };
}

function makeWorkflow(overrides: Partial<Workflow> = {}): Workflow {
  return {
    version: 1,
    name: 'TEST_WORKFLOW',
    label: 'Test Workflow',
    initialState: 'PENDING',
    states: {
      PENDING: makeState('PENDING', false),
      PUBLISHED: makeState('PUBLISHED', true),
    },
    transitions: [makeTransition()],
    ...overrides,
  };
}

function makeCtx(config: Record<string, unknown> = {}) {
  return {
    site: { id: 'site-1', name: 'test-site' },
    submission: { id: 'sub-1' },
    $config: config,
  };
}

const SUBMISSION_VERSION = {
  id: 'sv-1',
  status: 'PENDING',
  submission: { id: 'sub-1' },
};

const SUBMISSION_DTO = {
  id: 'sub-1',
  site_name: 'test-site',
  status: 'PUBLISHED',
};

function makeArgs(
  options: {
    method?: string;
    body?: string | null;
    headers?: Record<string, string>;
  } = {},
) {
  const method = options.method ?? 'PUT';
  const init: RequestInit = {
    method,
    headers: options.headers,
  };
  if (options.body !== undefined && options.body !== null) {
    init.body = options.body;
  }
  return {
    request: new Request('http://localhost/v1/sites/test-site/submissions/sub-1/publish', init),
    params: { siteName: 'test-site', submissionId: 'sub-1' },
    context: {},
  } as never;
}

describe('v1.sites.$siteName.submissions.$submissionId.publish', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withScopedSubmissionContext.mockResolvedValue(makeCtx());
    dbGetLatestSubmissionVersionFromSubmission.mockResolvedValue(SUBMISSION_VERSION);
    dbGetWorkflowForSubmission.mockResolvedValue(makeWorkflow());
    transitionSubmissionVersion.mockResolvedValue({
      ...SUBMISSION_VERSION,
      status: 'PUBLISHED',
    });
    getSubmissionDto.mockResolvedValue(SUBMISSION_DTO);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loader returns 405 Method Not Allowed', async () => {
    const response = await loader();
    expect(response).toBeInstanceOf(Response);
    expect(response.status).toBe(405);
  });

  it('requires site.publishing scope and propagates context errors', async () => {
    withScopedSubmissionContext.mockRejectedValue(
      new Response('Forbidden', { status: 403, statusText: 'Forbidden' }),
    );
    const args = makeArgs();

    await expect(action(args)).rejects.toMatchObject({ status: 403 });
    expect(withScopedSubmissionContext).toHaveBeenCalledWith(args, [site.publishing]);
    expect(dbGetLatestSubmissionVersionFromSubmission).not.toHaveBeenCalled();
  });

  it('throws 405 for non-PUT methods without querying submission versions', async () => {
    await expect(action(makeArgs({ method: 'POST' }))).rejects.toMatchObject({ status: 405 });
    await expect(action(makeArgs({ method: 'DELETE' }))).rejects.toMatchObject({ status: 405 });
    expect(dbGetLatestSubmissionVersionFromSubmission).not.toHaveBeenCalled();
  });

  it('throws 404 when no latest submission version exists', async () => {
    dbGetLatestSubmissionVersionFromSubmission.mockResolvedValue(null);

    await expect(action(makeArgs())).rejects.toMatchObject({ status: 404 });
    expect(dbGetLatestSubmissionVersionFromSubmission).toHaveBeenCalledWith('test-site', 'sub-1');
    expect(dbGetWorkflowForSubmission).not.toHaveBeenCalled();
  });

  it('throws 400 when the workflow has no published state', async () => {
    dbGetWorkflowForSubmission.mockResolvedValue(
      makeWorkflow({
        states: {
          PENDING: makeState('PENDING', false),
          ARCHIVED: makeState('ARCHIVED', false),
        },
        transitions: [],
      }),
    );

    const thrown = await action(makeArgs()).catch((err: unknown) => err);
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(400);
    expect(await (thrown as Response).text()).toContain('does not have a published state');
    expect(transitionSubmissionVersion).not.toHaveBeenCalled();
  });

  it('prefers PUBLISHED when multiple published states exist and returns the submission DTO', async () => {
    const workflow = makeWorkflow({
      states: {
        PENDING: makeState('PENDING', false),
        PUBLISHED_EARLY: makeState('PUBLISHED_EARLY', true),
        PUBLISHED: makeState('PUBLISHED', true),
      },
    });
    dbGetWorkflowForSubmission.mockResolvedValue(workflow);
    const ctx = makeCtx();
    withScopedSubmissionContext.mockResolvedValue(ctx);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = await action(makeArgs());

    expect(result).toEqual(SUBMISSION_DTO);
    expect(warnSpy).not.toHaveBeenCalled();
    expect(dbGetWorkflowForSubmission).toHaveBeenCalledWith(ctx, 'sub-1', mockExtensions);
    expect(transitionSubmissionVersion).toHaveBeenCalledWith(
      ctx,
      SUBMISSION_VERSION,
      workflow,
      'PUBLISHED',
      undefined,
    );
    expect(getSubmissionDto).toHaveBeenCalledWith(ctx, 'sub-1', mockExtensions);
  });

  it('falls back to the first published state with a warning when no state is named PUBLISHED', async () => {
    const workflow = makeWorkflow({
      states: {
        PENDING: makeState('PENDING', false),
        LIVE: makeState('LIVE', true),
        POSTED: makeState('POSTED', true),
      },
      transitions: [
        makeTransition({
          name: 'go_live',
          sourceStateName: 'PENDING',
          targetStateName: 'LIVE',
          labels: { button: 'Go live', confirmation: 'Go live?', success: 'Live' },
        }),
      ],
    });
    dbGetWorkflowForSubmission.mockResolvedValue(workflow);
    const ctx = makeCtx();
    withScopedSubmissionContext.mockResolvedValue(ctx);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = await action(makeArgs());

    expect(result).toEqual(SUBMISSION_DTO);
    expect(warnSpy).toHaveBeenCalledOnce();
    expect(transitionSubmissionVersion).toHaveBeenCalledWith(
      ctx,
      SUBMISSION_VERSION,
      workflow,
      'LIVE',
      undefined,
    );
  });

  it('throws 400 when no transition exists from the current status to the published state', async () => {
    dbGetLatestSubmissionVersionFromSubmission.mockResolvedValue({
      ...SUBMISSION_VERSION,
      status: 'DRAFT',
    });

    const thrown = await action(makeArgs()).catch((err: unknown) => err);
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(400);
    expect(await (thrown as Response).text()).toContain(
      'No transition found from DRAFT to PUBLISHED',
    );
    expect(transitionSubmissionVersion).not.toHaveBeenCalled();
  });

  it('allows wildcard transitions (sourceStateName: null) to the published state', async () => {
    const workflow = makeWorkflow({
      transitions: [
        makeTransition({
          name: 'publish_any',
          sourceStateName: null,
          targetStateName: 'PUBLISHED',
        }),
      ],
    });
    dbGetWorkflowForSubmission.mockResolvedValue(workflow);
    dbGetLatestSubmissionVersionFromSubmission.mockResolvedValue({
      ...SUBMISSION_VERSION,
      status: 'IN_REVIEW',
    });

    const result = await action(makeArgs());

    expect(result).toEqual(SUBMISSION_DTO);
    expect(transitionSubmissionVersion).toHaveBeenCalledOnce();
  });

  it('passes a validated ISO date from the JSON body to transition', async () => {
    const ctx = makeCtx();
    withScopedSubmissionContext.mockResolvedValue(ctx);
    const workflow = makeWorkflow();
    dbGetWorkflowForSubmission.mockResolvedValue(workflow);

    const result = await action(
      makeArgs({
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: '2026-12-01' }),
      }),
    );

    expect(result).toEqual(SUBMISSION_DTO);
    expect(transitionSubmissionVersion).toHaveBeenCalledWith(
      ctx,
      SUBMISSION_VERSION,
      workflow,
      'PUBLISHED',
      '2026-12-01',
    );
  });

  it('treats malformed JSON body as empty and transitions with date undefined', async () => {
    const ctx = makeCtx();
    withScopedSubmissionContext.mockResolvedValue(ctx);
    const workflow = makeWorkflow();
    dbGetWorkflowForSubmission.mockResolvedValue(workflow);

    const result = await action(
      makeArgs({
        headers: { 'Content-Type': 'application/json' },
        body: '{not-valid-json',
      }),
    );

    expect(result).toEqual(SUBMISSION_DTO);
    expect(transitionSubmissionVersion).toHaveBeenCalledWith(
      ctx,
      SUBMISSION_VERSION,
      workflow,
      'PUBLISHED',
      undefined,
    );
  });

  it('throws 400 when date is not a valid ISO calendar date', async () => {
    await expect(
      action(
        makeArgs({
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: '2026-12-01T00:00:00Z' }),
        }),
      ),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      action(
        makeArgs({
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: 'not-a-date' }),
        }),
      ),
    ).rejects.toMatchObject({ status: 400 });

    expect(transitionSubmissionVersion).not.toHaveBeenCalled();
  });

  it('rethrows 413 when the JSON body exceeds the configured jsonBody byte cap', async () => {
    withScopedSubmissionContext.mockResolvedValue(
      makeCtx({
        api: {
          jobsApiLimits: {
            payload: {
              maxBytes: { jsonBody: 32 },
            },
          },
        },
      }),
    );

    const oversized = JSON.stringify({ date: '2026-12-01', pad: 'x'.repeat(64) });
    await expect(
      action(
        makeArgs({
          headers: { 'Content-Type': 'application/json' },
          body: oversized,
        }),
      ),
    ).rejects.toMatchObject({ status: 413 });
    expect(transitionSubmissionVersion).not.toHaveBeenCalled();
  });
});
