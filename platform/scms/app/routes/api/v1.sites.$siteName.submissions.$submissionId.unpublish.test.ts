/* eslint-disable import/no-extraneous-dependencies */
/**
 * Unit tests for `PUT /v1/sites/:siteName/submissions/:submissionId/unpublish`.
 *
 * Covers method and scope guards, published submission version lookup, workflow
 * `UNPUBLISHED` state and transition checks (explicit and wildcard), transition
 * error propagation, and DTO response wiring.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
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

const { loader, action } = await import('./v1.sites.$siteName.submissions.$submissionId.unpublish');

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
    name: 'unpublish',
    sourceStateName: 'PUBLISHED',
    targetStateName: 'UNPUBLISHED',
    labels: { button: 'Unpublish', confirmation: 'Unpublish?', success: 'Unpublished' },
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
      UNPUBLISHED: makeState('UNPUBLISHED', false),
    },
    transitions: [makeTransition()],
    ...overrides,
  };
}

function makeCtx() {
  return {
    site: { id: 'site-1', name: 'test-site' },
    submission: { id: 'sub-1' },
  };
}

const PUBLISHED_VERSION = {
  id: 'sv-published',
  status: 'PUBLISHED',
  submission: { id: 'sub-1' },
};

const SUBMISSION_DTO = {
  id: 'sub-1',
  site_name: 'test-site',
  status: 'UNPUBLISHED',
};

function makeArgs(options: { method?: string } = {}) {
  return {
    request: new Request('http://localhost/v1/sites/test-site/submissions/sub-1/unpublish', {
      method: options.method ?? 'PUT',
    }),
    params: { siteName: 'test-site', submissionId: 'sub-1' },
    context: {},
  } as never;
}

describe('v1.sites.$siteName.submissions.$submissionId.unpublish', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withScopedSubmissionContext.mockResolvedValue(makeCtx());
    dbGetLatestSubmissionVersionFromSubmission.mockResolvedValue(PUBLISHED_VERSION);
    dbGetWorkflowForSubmission.mockResolvedValue(makeWorkflow());
    transitionSubmissionVersion.mockResolvedValue({
      ...PUBLISHED_VERSION,
      status: 'UNPUBLISHED',
    });
    getSubmissionDto.mockResolvedValue(SUBMISSION_DTO);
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
    await expect(action(makeArgs({ method: 'PATCH' }))).rejects.toMatchObject({ status: 405 });
    expect(dbGetLatestSubmissionVersionFromSubmission).not.toHaveBeenCalled();
  });

  it('looks up the latest PUBLISHED version and throws 404 when none exists', async () => {
    dbGetLatestSubmissionVersionFromSubmission.mockResolvedValue(null);

    await expect(action(makeArgs())).rejects.toMatchObject({ status: 404 });
    expect(dbGetLatestSubmissionVersionFromSubmission).toHaveBeenCalledWith(
      'test-site',
      'sub-1',
      'PUBLISHED',
    );
    expect(dbGetWorkflowForSubmission).not.toHaveBeenCalled();
    expect(transitionSubmissionVersion).not.toHaveBeenCalled();
  });

  it('throws 400 when the workflow has no UNPUBLISHED state', async () => {
    dbGetWorkflowForSubmission.mockResolvedValue(
      makeWorkflow({
        states: {
          PENDING: makeState('PENDING', false),
          PUBLISHED: makeState('PUBLISHED', true),
        },
        transitions: [],
      }),
    );

    const thrown = await action(makeArgs()).catch((err: unknown) => err);
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(400);
    expect(await (thrown as Response).text()).toContain(
      'The workflow TEST_WORKFLOW does not have an UNPUBLISHED state',
    );
    expect(transitionSubmissionVersion).not.toHaveBeenCalled();
  });

  it('throws 400 when no transition exists from the version status to UNPUBLISHED', async () => {
    dbGetWorkflowForSubmission.mockResolvedValue(
      makeWorkflow({
        transitions: [
          makeTransition({
            sourceStateName: 'PENDING',
            targetStateName: 'UNPUBLISHED',
          }),
        ],
      }),
    );

    const thrown = await action(makeArgs()).catch((err: unknown) => err);
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(400);
    expect(await (thrown as Response).text()).toContain(
      'No transition found from PUBLISHED to UNPUBLISHED in workflow TEST_WORKFLOW',
    );
    expect(transitionSubmissionVersion).not.toHaveBeenCalled();
  });

  it('transitions the latest PUBLISHED version to UNPUBLISHED and returns the submission DTO', async () => {
    const ctx = makeCtx();
    const workflow = makeWorkflow();
    const versionFromDb = {
      ...PUBLISHED_VERSION,
      submission: { id: 'sub-from-version' },
    };
    withScopedSubmissionContext.mockResolvedValue(ctx);
    dbGetLatestSubmissionVersionFromSubmission.mockResolvedValue(versionFromDb);
    dbGetWorkflowForSubmission.mockResolvedValue(workflow);
    transitionSubmissionVersion.mockResolvedValue({
      ...versionFromDb,
      status: 'UNPUBLISHED',
      submission: { id: 'sub-updated' },
    });

    const result = await action(makeArgs());

    expect(result).toEqual(SUBMISSION_DTO);
    expect(dbGetLatestSubmissionVersionFromSubmission).toHaveBeenCalledWith(
      'test-site',
      'sub-1',
      'PUBLISHED',
    );
    expect(dbGetWorkflowForSubmission).toHaveBeenCalledWith(
      ctx,
      'sub-from-version',
      mockExtensions,
    );
    expect(transitionSubmissionVersion).toHaveBeenCalledWith(
      ctx,
      versionFromDb,
      workflow,
      'UNPUBLISHED',
    );
    expect(getSubmissionDto).toHaveBeenCalledWith(ctx, 'sub-updated', mockExtensions);
  });

  it('supports wildcard transitions (sourceStateName: null) to UNPUBLISHED', async () => {
    const ctx = makeCtx();
    const workflow = makeWorkflow({
      transitions: [makeTransition({ sourceStateName: null, targetStateName: 'UNPUBLISHED' })],
    });
    withScopedSubmissionContext.mockResolvedValue(ctx);
    dbGetWorkflowForSubmission.mockResolvedValue(workflow);

    const result = await action(makeArgs());

    expect(result).toEqual(SUBMISSION_DTO);
    expect(transitionSubmissionVersion).toHaveBeenCalledWith(
      ctx,
      PUBLISHED_VERSION,
      workflow,
      'UNPUBLISHED',
    );
  });

  it('propagates errors from transition without fetching the submission DTO', async () => {
    transitionSubmissionVersion.mockRejectedValue(
      new Response('Cannot unpublish submission with registered DOI', { status: 400 }),
    );

    await expect(action(makeArgs())).rejects.toMatchObject({ status: 400 });
    expect(getSubmissionDto).not.toHaveBeenCalled();
  });
});
