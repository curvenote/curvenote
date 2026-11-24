/* eslint-disable import/no-extraneous-dependencies */
/**
 * A job id that already exists is refused with 409 when the caller
 * asks for it (`onExistingId: 'reject'`, which POST /v1/jobs passes), before anything is inserted
 * or dispatched, so a reused id never dispatches, fails or cancels the existing job.
 *
 * Internal callers pass no option and keep the idempotent insert. The HTTP allow-list
 * (CLI_CHECK only) lives in the route, never here: every server-side creator calls these functions
 * directly with its own job type, and must keep inserting and dispatching. The route side of this
 * is platform/scms/app/routes/api/v1.jobs.create.test.ts.
 *
 * The database is a small in-memory fake. The dispatch is replaced by a spy that mints a real
 * handshake for the message (as `dispatchJobWithHandshake` does), so a captured message can be fed
 * to the real `processJobMessage` to show what the queue consumer would do with it.
 */
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import { legacy, testConfig } from '../../src/testing/index.js';

type Row = Record<string, any>;

const state = vi.hoisted(() => ({
  jobs: new Map<string, Record<string, any>>(),
  linkedJobs: [] as Record<string, any>[],
  activities: [] as Record<string, any>[],
  versions: new Map<string, Record<string, any>>(),
  dispatched: [] as { job_id: string; job_type: string; handshake: string }[],
  config: undefined as any,
}));

const dispatchJobWithHandshake = vi.hoisted(() => vi.fn());
const handleTransportFailure = vi.hoisted(() => vi.fn());
const runHandler = vi.hoisted(() => vi.fn());

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => state.config),
}));

vi.mock('../../src/backend/prisma.server.js', () => {
  const fake: Record<string, any> = {
    job: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => {
        const row = state.jobs.get(where.id);
        return row ? structuredClone(row) : null;
      }),
      create: vi.fn(async ({ data }: { data: Row }) => {
        if (state.jobs.has(data.id)) throw new Error(`duplicate job id ${data.id}`);
        state.jobs.set(data.id, structuredClone(data));
        return structuredClone(data);
      }),
      update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const row = state.jobs.get(where.id);
        if (!row) throw new Error(`no job ${where.id}`);
        Object.assign(row, data);
        return structuredClone(row);
      }),
    },
    linkedJob: {
      create: vi.fn(async ({ data }: { data: Row }) => {
        state.linkedJobs.push(data);
        return { id: data.id };
      }),
    },
    activity: {
      create: vi.fn(async ({ data }: { data: Row }) => {
        state.activities.push(data);
        return { id: data.id };
      }),
    },
    submissionVersion: {
      update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const row = state.versions.get(where.id) ?? { id: where.id };
        Object.assign(row, data);
        state.versions.set(where.id, row);
        return { ...row, submission: { id: 'sub-1' } };
      }),
    },
  };
  fake.$transaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(fake));
  return { getPrismaClient: vi.fn(async () => fake) };
});

vi.mock('../../src/backend/jobs/enqueue/dispatchJob.server.js', () => ({
  dispatchJobWithHandshake,
  dispatchJob: vi.fn(),
}));

// Scope and live-DOI checks at enqueue have their own tests (validateEnqueuePublishingScopes.test.ts)
vi.mock('../../src/backend/jobs/enqueue/validateEnqueuePublishingScopes.server.js', () => ({
  validateEnqueuePublishingScopes: vi.fn(async () => undefined),
}));
vi.mock('../../src/backend/jobs/enqueue/validateEnqueueLiveDoi.server.js', () => ({
  validateEnqueueLiveDoi: vi.fn(async () => undefined),
}));

vi.mock('../../src/backend/jobs/run/handleTransportFailure.server.js', () => ({
  handleTransportFailure,
}));
vi.mock('../../src/backend/jobs/run/runHandler.server.js', () => ({ runHandler }));

import { enqueueAndDispatchJob } from '../../src/backend/jobs/enqueue/enqueueAndDispatchJob.server.js';
import { processJobMessage } from '../../src/backend/jobs/run/processJobMessage.server.js';
import transitionSubmissionVersion from '../../src/backend/loaders/sites/submissions/versions/transition.server.js';

const EXISTING_ID = '018b9034-d660-7a20-9135-5794c1eb0bfc';
const OWNER = 'owner-1';
const ATTACKER = 'attacker-1';

function seedJob(
  id: string,
  job_type: string,
  status: JobStatus,
  opts: { invoked_by_id?: string | null; results?: Row; payload?: Row } = {},
) {
  const row = {
    id,
    job_type,
    status,
    invoked_by_id: opts.invoked_by_id === undefined ? OWNER : opts.invoked_by_id,
    payload: opts.payload ?? { submission_version_id: 'sv-owner', site_id: 'site-1' },
    results: opts.results ?? { owner: 'results' },
    messages: ['owner message'],
    activity_type: null,
    depends_on_job_id: null,
    trigger_on: null,
    scheduled_at: null,
    date_created: '2026-11-13T00:00:00.000Z',
    date_modified: '2026-11-13T00:00:00.000Z',
  };
  state.jobs.set(id, structuredClone(row));
  return row;
}

async function caughtStatus(promise: Promise<unknown>): Promise<number | 'resolved'> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof Response) return err.status;
    throw err;
  }
  return 'resolved';
}

/** What the queue consumer does with every message dispatched so far. */
async function drainDispatched() {
  for (const message of state.dispatched) {
    await processJobMessage(message, { deliveryCount: 1, messageId: 'msg-1' });
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  state.jobs.clear();
  state.linkedJobs.length = 0;
  state.activities.length = 0;
  state.versions.clear();
  state.dispatched.length = 0;
  state.config = testConfig();
  dispatchJobWithHandshake.mockImplementation(async (job: { id: string; job_type: string }) => {
    state.dispatched.push({
      job_id: job.id,
      job_type: job.job_type,
      handshake: legacy.jobToken(job.id, job.job_type),
    });
    return { messageId: String(state.dispatched.length) };
  });
  runHandler.mockResolvedValue(undefined);
  handleTransportFailure.mockResolvedValue(undefined);
});

describe('enqueueAndDispatchJob with onExistingId: reject', () => {
  test('reusing an existing job id does not dispatch (409, existing row untouched)', async () => {
    const before = seedJob(EXISTING_ID, 'PUBLISH', JobStatus.CANCELLED);

    const status = await caughtStatus(
      enqueueAndDispatchJob({
        job_id: EXISTING_ID,
        job_type: 'CONVERTER_TASK',
        payload: { work_version_id: 'wv-victim' },
        invoked_by_id: ATTACKER,
        results: { forged: true },
        onExistingId: 'reject',
      } as any),
    );

    expect(status).toBe(409);
    expect(dispatchJobWithHandshake).not.toHaveBeenCalled();
    expect(state.jobs.get(EXISTING_ID)).toEqual(before);
    expect(state.linkedJobs).toEqual([]);
  });

  test.each([
    ['PUBLISH', JobStatus.CANCELLED, 'CONVERTER_TASK'],
    ['UNPUBLISH', JobStatus.RUNNING, 'CHECK'],
    ['PUBLISH', JobStatus.QUEUED, 'UNPUBLISH'],
  ])(
    'reusing the id of a %s job (%s) as %s never reaches the transport-failure path, and the job keeps its status',
    async (existingType, existingStatus, callerType) => {
      seedJob(EXISTING_ID, existingType, existingStatus);

      await caughtStatus(
        enqueueAndDispatchJob({
          job_id: EXISTING_ID,
          job_type: callerType,
          payload: {},
          invoked_by_id: ATTACKER,
          onExistingId: 'reject',
        } as any),
      );
      await drainDispatched();

      expect(handleTransportFailure).not.toHaveBeenCalled();
      expect(runHandler).not.toHaveBeenCalled();
      expect(state.jobs.get(EXISTING_ID)?.status).toBe(existingStatus);
      expect(state.jobs.get(EXISTING_ID)?.job_type).toBe(existingType);
    },
  );

  test('reusing the id of a CLI_CHECK job as CLI_CHECK is 409 and leaves owner and results alone', async () => {
    const before = seedJob(EXISTING_ID, 'CLI_CHECK', JobStatus.QUEUED, {
      payload: { site: 'test-site' },
      results: { checks: { venue: 'test-site' } },
    });

    const status = await caughtStatus(
      enqueueAndDispatchJob({
        job_id: EXISTING_ID,
        job_type: 'CLI_CHECK',
        payload: { site: 'test-site' },
        invoked_by_id: ATTACKER,
        results: { forged: true },
        onExistingId: 'reject',
      } as any),
    );

    expect(status).toBe(409);
    expect(state.jobs.get(EXISTING_ID)).toEqual(before);
    expect(dispatchJobWithHandshake).not.toHaveBeenCalled();
  });

  test('the 409 comes before any dependent row is inserted', async () => {
    seedJob(EXISTING_ID, 'PUBLISH', JobStatus.COMPLETED);

    const status = await caughtStatus(
      enqueueAndDispatchJob({
        job_id: EXISTING_ID,
        job_type: 'PUBLISH',
        payload: {},
        invoked_by_id: ATTACKER,
        onExistingId: 'reject',
        dependents: [{ job_id: 'dep-1', job_type: 'CHECK', payload: {}, trigger_on: 'success' }],
      } as any),
    );

    expect(status).toBe(409);
    expect(state.jobs.has('dep-1')).toBe(false);
    expect(dispatchJobWithHandshake).not.toHaveBeenCalled();
  });

  test('a new id with onExistingId: reject inserts and dispatches as before', async () => {
    const result = await enqueueAndDispatchJob({
      job_id: 'new-job',
      job_type: 'CONVERTER_TASK',
      payload: {},
      invoked_by_id: OWNER,
      onExistingId: 'reject',
    } as any);

    expect(result).toMatchObject({ job_id: 'new-job', status: 'DISPATCHED' });
    expect(state.jobs.get('new-job')).toMatchObject({
      job_type: 'CONVERTER_TASK',
      status: JobStatus.QUEUED,
      invoked_by_id: OWNER,
    });
    expect(dispatchJobWithHandshake).toHaveBeenCalledOnce();
  });
});

describe('internal callers (no option) keep the idempotent insert', () => {
  test('internal callers without the option keep idempotent insert: the existing row is returned and the parent dispatched as before', async () => {
    const before = seedJob(EXISTING_ID, 'CONVERTER_TASK', JobStatus.QUEUED);

    const result = await enqueueAndDispatchJob({
      job_id: EXISTING_ID,
      job_type: 'CONVERTER_TASK',
      payload: {},
      invoked_by_id: OWNER,
    });

    expect(result).toMatchObject({ job_id: EXISTING_ID, status: 'DISPATCHED' });
    expect(state.jobs.get(EXISTING_ID)).toEqual(before);
    expect(dispatchJobWithHandshake).toHaveBeenCalledOnce();
    expect(dispatchJobWithHandshake).toHaveBeenCalledWith({
      id: EXISTING_ID,
      job_type: 'CONVERTER_TASK',
    });
  });

  test("onExistingId: 'return' is today's behavior", async () => {
    seedJob(EXISTING_ID, 'CONVERTER_TASK', JobStatus.QUEUED);

    const result = await enqueueAndDispatchJob({
      job_id: EXISTING_ID,
      job_type: 'CONVERTER_TASK',
      payload: {},
      onExistingId: 'return',
    } as any);

    expect(result).toMatchObject({ job_id: EXISTING_ID, status: 'DISPATCHED' });
    expect(dispatchJobWithHandshake).toHaveBeenCalledOnce();
  });
});

describe('the HTTP allow-list is the route’s, not the enqueue functions’ (server-side creators keep working)', () => {
  const SERVER_SIDE_TYPES = [
    'PUBLISH',
    'UNPUBLISH',
    'CONVERTER_TASK',
    'CHECK',
    'FOUNDRY_INGEST',
    'FOUNDRY_CONTENT_IMPORT',
    'CROSSREF_DEPOSIT',
    'CROSSREF_POLL',
    'DOI_SERVICE_ADD',
    'TEST_EXTENSION_JOB',
  ];

  test.each(SERVER_SIDE_TYPES)(
    'enqueueAndDispatchJob inserts and dispatches a %s job for an in-process caller',
    async (jobType) => {
      const result = await enqueueAndDispatchJob({
        job_id: `job-${jobType}`,
        job_type: jobType,
        payload: { submission_version_id: 'sv-1' },
        invoked_by_id: OWNER,
      });

      expect(result).toMatchObject({ job_id: `job-${jobType}`, status: 'DISPATCHED' });
      expect(state.jobs.get(`job-${jobType}`)).toMatchObject({
        job_type: jobType,
        status: JobStatus.QUEUED,
        invoked_by_id: OWNER,
      });
      expect(dispatchJobWithHandshake).toHaveBeenCalledWith({
        id: `job-${jobType}`,
        job_type: jobType,
      });
    },
  );

  test('converter enqueue: CONVERTER_TASK as the work routes send it (export to PDF) is inserted, linked to the work version and dispatched', async () => {
    const result = await enqueueAndDispatchJob({
      job_id: 'job-convert',
      job_type: 'CONVERTER_TASK',
      payload: {
        work_version_id: 'wv-1',
        target: 'pdf',
        conversion_type: 'docx-pd-curvenote-pdf',
      },
      invoked_by_id: OWNER,
    });

    expect(result).toMatchObject({ job_id: 'job-convert', status: 'DISPATCHED' });
    expect(state.jobs.get('job-convert')).toMatchObject({
      job_type: 'CONVERTER_TASK',
      status: JobStatus.QUEUED,
      invoked_by_id: OWNER,
      activity_type: 'CONVERTER_TASK_STARTED',
    });
    expect(state.linkedJobs).toEqual([
      expect.objectContaining({ job_id: 'job-convert', work_version_id: 'wv-1' }),
    ]);
    expect(dispatchJobWithHandshake).toHaveBeenCalledWith({
      id: 'job-convert',
      job_type: 'CONVERTER_TASK',
    });
  });

  test('transition path: a job-based publish transition still inserts a PUBLISH job owned by the user and dispatches it', async () => {
    const user = {
      id: OWNER,
      system_role: 'USER',
      site_roles: [],
      work_roles: [],
      roles: [],
      linkedAccounts: [],
    };
    const ctx = {
      user,
      site: { id: 'site-1', name: 'test-site' },
      asBaseUrl: (p: string) => `https://scms.test${p}`,
      sendSlackNotification: vi.fn(async () => undefined),
    };
    const existing = {
      id: 'sv-1',
      status: 'PENDING',
      date_published: null,
      transition: null,
      job_id: null,
      work_version_id: 'wv-1',
      submission: { id: 'sub-1', site_id: 'site-1' },
      work_version: { cdn: 'https://cdn.test', cdn_key: 'key-1' },
    };
    const workflow = {
      name: 'test-workflow',
      label: 'Test workflow',
      initialState: 'PENDING',
      states: {
        PENDING: { name: 'PENDING', label: 'Pending', published: false },
        PUBLISHED: { name: 'PUBLISHED', label: 'Published', published: true },
      },
      transitions: [
        {
          name: 'publish',
          labels: { button: 'Publish' },
          sourceStateName: 'PENDING',
          targetStateName: 'PUBLISHED',
          requiresJob: true,
          requiredScopes: [],
          options: { jobType: 'publish' },
        },
      ],
    };

    await transitionSubmissionVersion(
      ctx as any,
      existing as any,
      workflow as any,
      'PUBLISHED',
      '2026-11-13',
    );

    const created = [...state.jobs.values()];
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      job_type: 'PUBLISH',
      status: JobStatus.QUEUED,
      invoked_by_id: OWNER,
    });
    expect(created[0].payload).toMatchObject({ submission_version_id: 'sv-1', user_id: OWNER });
    expect(dispatchJobWithHandshake).toHaveBeenCalledWith({
      id: created[0].id,
      job_type: 'PUBLISH',
    });
  });
});
