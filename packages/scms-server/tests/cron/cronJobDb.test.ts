/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CronJobTargetAuth, CronJobTargetType } from '@curvenote/scms-db';

const mockCronJobCreate = vi.fn();
const mockCronJobFindUnique = vi.fn();
const mockCronJobUpdate = vi.fn();

const state = vi.hoisted(() => ({ cron: undefined as string | undefined }));

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => ({
    api: {
      url: 'http://localhost:3031/v1',
      tasksCallbackUrl: 'http://host.docker.internal:3031/v1',
      ...(state.cron ? { machineTokenFormats: { cron: state.cron } } : {}),
    },
  })),
}));

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    cronJob: {
      create: mockCronJobCreate,
      findUnique: mockCronJobFindUnique,
      update: mockCronJobUpdate,
    },
  })),
}));

const { dbCreateCronJob, dbUpdateCronJob, dbSeedBuiltinCronJob, dbSetCronJobEnabled } =
  await import('../../src/backend/cron/cronJobDb.server.js');

describe('cronJobDb target_url validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCronJobCreate.mockResolvedValue({ id: 'cron-1' });
    mockCronJobUpdate.mockResolvedValue({ id: 'cron-1' });
  });

  it('rejects disallowed target_url at create time', async () => {
    await expect(
      dbCreateCronJob('cron-1', {
        name: 'bad-host',
        schedule: '* * * * *',
        target_type: CronJobTargetType.HTTP,
        target_url: 'https://evil.example/v1/hooks/sweep',
        target_auth: CronJobTargetAuth.HANDSHAKE,
        target_scope: 'text-integrity-retry-sweep',
      }),
    ).rejects.toThrow(/host must match our own API host/);

    expect(mockCronJobCreate).not.toHaveBeenCalled();
  });

  it('accepts allowed target_url at create time', async () => {
    await dbCreateCronJob('cron-1', {
      name: 'sweep',
      schedule: '* * * * *',
      target_type: CronJobTargetType.HTTP,
      target_url: 'http://localhost:3031/v1/hooks/text-integrity/retry-sweep',
      target_auth: CronJobTargetAuth.HANDSHAKE,
      target_scope: 'text-integrity-retry-sweep',
    });

    expect(mockCronJobCreate).toHaveBeenCalledOnce();
  });

  it('derives HANDSHAKE target_scope from target_url at create time', async () => {
    await dbCreateCronJob('cron-1', {
      name: 'sweep',
      schedule: '* * * * *',
      target_type: CronJobTargetType.HTTP,
      target_url: 'http://localhost:3031/v1/hooks/text-integrity/retry-sweep',
    });

    expect(mockCronJobCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          target_auth: CronJobTargetAuth.HANDSHAKE,
          target_scope: 'POST:/v1/hooks/text-integrity/retry-sweep',
        }),
      }),
    );
  });

  it('rejects HANDSHAKE HTTP cron without target_url or target_scope at create time', async () => {
    await expect(
      dbCreateCronJob('cron-1', {
        name: 'missing-scope',
        schedule: '* * * * *',
        target_type: CronJobTargetType.HTTP,
        target_url: null,
        target_auth: CronJobTargetAuth.HANDSHAKE,
      }),
    ).rejects.toThrow(/HANDSHAKE cron missing target_scope/);

    expect(mockCronJobCreate).not.toHaveBeenCalled();
  });

  it('allows HTTP cron without target_url (scope-resolved at runtime)', async () => {
    await dbCreateCronJob('cron-1', {
      name: 'drain',
      schedule: '* * * * *',
      target_type: CronJobTargetType.HTTP,
      target_url: null,
      target_auth: CronJobTargetAuth.HANDSHAKE,
      target_scope: 'POST:/v1/jobs/push-to-drain',
    });

    expect(mockCronJobCreate).toHaveBeenCalledOnce();
  });

  it('allows text-integrity retry sweep without target_url', async () => {
    await dbCreateCronJob('cron-2', {
      name: 'retry-sweep',
      schedule: '*/5 * * * *',
      target_type: CronJobTargetType.HTTP,
      target_url: null,
      target_auth: CronJobTargetAuth.HANDSHAKE,
      target_scope: 'POST:/v1/hooks/text-integrity/retry-sweep',
    });

    expect(mockCronJobCreate).toHaveBeenCalledOnce();
  });

  it('rejects disallowed target_url at update time', async () => {
    mockCronJobFindUnique.mockResolvedValue({
      id: 'cron-1',
      schedule: '* * * * *',
      timezone: 'UTC',
      target_type: CronJobTargetType.HTTP,
      target_url: 'http://localhost:3031/v1/hooks/text-integrity/retry-sweep',
    });

    await expect(
      dbUpdateCronJob('cron-1', {
        target_url: 'https://evil.example/v1/hooks/sweep',
      }),
    ).rejects.toThrow(/host must match our own API host/);

    expect(mockCronJobUpdate).not.toHaveBeenCalled();
  });

  it('derives HANDSHAKE target_scope from target_url at update time', async () => {
    mockCronJobFindUnique.mockResolvedValue({
      id: 'cron-1',
      schedule: '* * * * *',
      timezone: 'UTC',
      target_type: CronJobTargetType.HTTP,
      target_url: 'http://localhost:3031/v1/hooks/text-integrity/retry-sweep',
      http_method: 'POST',
      target_auth: CronJobTargetAuth.HANDSHAKE,
      target_scope: 'old-scope',
    });

    await dbUpdateCronJob('cron-1', { target_scope: null });

    expect(mockCronJobUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          target_scope: 'POST:/v1/hooks/text-integrity/retry-sweep',
        }),
      }),
    );
  });

  it('derives target_scope when updating an HTTP cron to HANDSHAKE auth', async () => {
    mockCronJobFindUnique.mockResolvedValue({
      id: 'cron-1',
      schedule: '* * * * *',
      timezone: 'UTC',
      target_type: CronJobTargetType.HTTP,
      target_url: 'http://localhost:3031/v1/jobs/push-to-drain',
      http_method: 'POST',
      target_auth: CronJobTargetAuth.NONE,
      target_scope: null,
    });

    await dbUpdateCronJob('cron-1', { target_auth: CronJobTargetAuth.HANDSHAKE });

    expect(mockCronJobUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          target_auth: CronJobTargetAuth.HANDSHAKE,
          target_scope: 'POST:/v1/jobs/push-to-drain',
        }),
      }),
    );
  });
});

describe('dbSeedBuiltinCronJob', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCronJobCreate.mockResolvedValue({ id: 'builtin-1' });
  });

  it('is a no-op when a row with this id already exists', async () => {
    mockCronJobFindUnique.mockResolvedValue({ id: 'builtin-1' });

    await dbSeedBuiltinCronJob('builtin-1', {
      name: 'sweep',
      schedule: '* * * * *',
      target_type: CronJobTargetType.HTTP,
      target_url: 'http://localhost:3031/v1/hooks/text-integrity/retry-sweep',
      target_auth: CronJobTargetAuth.HANDSHAKE,
      target_scope: 'text-integrity-retry-sweep',
    });

    expect(mockCronJobCreate).not.toHaveBeenCalled();
  });

  it('delegates to dbCreateCronJob (including target_url validation) when missing', async () => {
    mockCronJobFindUnique.mockResolvedValue(null);

    await expect(
      dbSeedBuiltinCronJob('builtin-1', {
        name: 'bad-host',
        schedule: '* * * * *',
        target_type: CronJobTargetType.HTTP,
        target_url: 'https://evil.example/v1/hooks/sweep',
        target_auth: CronJobTargetAuth.HANDSHAKE,
        target_scope: 'text-integrity-retry-sweep',
      }),
    ).rejects.toThrow(/host must match our own API host/);
    expect(mockCronJobCreate).not.toHaveBeenCalled();
  });

  it('recomputes next_run_at when re-enabling a job cleared by invalid-schedule disable', async () => {
    mockCronJobFindUnique.mockResolvedValue({
      id: 'cron-1',
      schedule: '0 * * * *',
      timezone: 'UTC',
      enabled: false,
      next_run_at: null,
      target_type: CronJobTargetType.JOB,
      target_url: null,
      http_method: 'POST',
      target_auth: CronJobTargetAuth.HANDSHAKE,
      target_scope: null,
    });

    await dbSetCronJobEnabled('cron-1', true);

    expect(mockCronJobUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          enabled: true,
          next_run_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        }),
      }),
    );
  });

  it('honors an explicit next_run_at override instead of computing one', async () => {
    mockCronJobFindUnique.mockResolvedValue(null);

    await dbSeedBuiltinCronJob('builtin-1', {
      name: 'sweep',
      schedule: '* * * * *',
      target_type: CronJobTargetType.HTTP,
      target_url: 'http://localhost:3031/v1/hooks/text-integrity/retry-sweep',
      target_auth: CronJobTargetAuth.HANDSHAKE,
      target_scope: 'text-integrity-retry-sweep',
      next_run_at: '2026-01-01T00:00:00.000Z',
    });

    expect(mockCronJobCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ next_run_at: '2026-01-01T00:00:00.000Z' }),
      }),
    );
  });
});

/**
 * Given the registered cron endpoints, a save checks the row. Under `cron: scoped` an
 * HTTP HANDSHAKE row must name a registered endpoint, and a JOB row may not start a job that needs
 * a person's job token or PUBLISH / UNPUBLISH (400). Under `legacy` the row is saved with one
 * warning. Without `cronEndpoints` (builtin seeds) nothing is checked, as today.
 */
describe('cronJobDb and the registered cron endpoints', () => {
  const REGISTERED = new Set(['POST:/v1/loopback']);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

  const httpRow = {
    name: 'sweep',
    schedule: '* * * * *',
    target_type: CronJobTargetType.HTTP,
    target_auth: CronJobTargetAuth.HANDSHAKE,
    target_scope: 'POST:/v1/hooks/test-ext/sweep',
  };
  const publishRow = {
    name: 'publish',
    schedule: '* * * * *',
    target_type: CronJobTargetType.JOB,
    target_auth: CronJobTargetAuth.NONE,
    job_type: 'PUBLISH',
  };

  async function refused(promise: Promise<unknown>, message: string) {
    let thrown: unknown;
    try {
      await promise;
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(400);
    expect(((await (thrown as Response).json()) as { message: string }).message).toBe(message);
  }

  beforeEach(() => {
    vi.clearAllMocks();
    state.cron = undefined;
    mockCronJobCreate.mockResolvedValue({ id: 'cron-1' });
    mockCronJobUpdate.mockResolvedValue({ id: 'cron-1' });
  });

  it('an unregistered target_scope is refused under scoped and saved with a warning under legacy', async () => {
    state.cron = 'scoped';
    await refused(
      dbCreateCronJob('cron-1', httpRow, { cronEndpoints: REGISTERED }),
      'target_scope is not a registered cron endpoint',
    );
    expect(mockCronJobCreate).not.toHaveBeenCalled();

    state.cron = 'legacy';
    await dbCreateCronJob('cron-1', httpRow, { cronEndpoints: REGISTERED });
    expect(mockCronJobCreate).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith('[cron] unregistered target_scope', {
      id: 'cron-1',
      target_scope: 'POST:/v1/hooks/test-ext/sweep',
    });
  });

  it('a registered target_scope is saved under scoped', async () => {
    state.cron = 'scoped';
    await dbCreateCronJob(
      'cron-1',
      { ...httpRow, target_scope: 'POST:/v1/loopback' },
      { cronEndpoints: REGISTERED },
    );
    expect(mockCronJobCreate).toHaveBeenCalledOnce();
    expect(warn).not.toHaveBeenCalled();
  });

  it('a target_scope derived from target_url is checked too', async () => {
    state.cron = 'scoped';
    const withoutScope = { ...httpRow, target_scope: undefined };
    await refused(
      dbCreateCronJob(
        'cron-1',
        { ...withoutScope, target_url: 'http://localhost:3031/v1/hooks/test-ext/sweep' },
        { cronEndpoints: REGISTERED },
      ),
      'target_scope is not a registered cron endpoint',
    );
  });

  it('a JOB row for PUBLISH is refused under scoped', async () => {
    state.cron = 'scoped';
    await refused(
      dbCreateCronJob('cron-1', publishRow, { cronEndpoints: REGISTERED }),
      'A cron JOB row cannot start PUBLISH under cron: scoped (it needs a job token for a person)',
    );
    expect(mockCronJobCreate).not.toHaveBeenCalled();

    state.cron = undefined;
    await dbCreateCronJob('cron-1', publishRow, { cronEndpoints: REGISTERED });
    expect(mockCronJobCreate).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith('[cron] JOB row needs a job token', {
      id: 'cron-1',
      job_type: 'PUBLISH',
    });
  });

  it('a JOB row for an in-process type is saved under scoped', async () => {
    state.cron = 'scoped';
    await dbCreateCronJob(
      'cron-1',
      { ...publishRow, job_type: 'LOOPBACK' },
      { cronEndpoints: REGISTERED },
    );
    expect(mockCronJobCreate).toHaveBeenCalledOnce();
  });

  it('an update to an unregistered target_scope is refused under scoped', async () => {
    state.cron = 'scoped';
    mockCronJobFindUnique.mockResolvedValue({
      id: 'cron-1',
      schedule: '* * * * *',
      timezone: 'UTC',
      enabled: true,
      next_run_at: '2026-07-03T12:00:00.000Z',
      target_type: CronJobTargetType.HTTP,
      target_url: null,
      http_method: 'POST',
      target_auth: CronJobTargetAuth.HANDSHAKE,
      target_scope: 'POST:/v1/loopback',
      job_type: null,
    });
    await refused(
      dbUpdateCronJob(
        'cron-1',
        { target_scope: 'POST:/v1/hooks/test-ext/sweep' },
        { cronEndpoints: REGISTERED },
      ),
      'target_scope is not a registered cron endpoint',
    );
    expect(mockCronJobUpdate).not.toHaveBeenCalled();
  });

  it('without cronEndpoints nothing is checked (builtin seeds), as today', async () => {
    state.cron = 'scoped';
    await dbCreateCronJob('cron-1', httpRow);
    await dbCreateCronJob('cron-2', publishRow);
    expect(mockCronJobCreate).toHaveBeenCalledTimes(2);
    mockCronJobFindUnique.mockResolvedValue(null);
    await dbSeedBuiltinCronJob('cron-3', httpRow);
    expect(mockCronJobCreate).toHaveBeenCalledTimes(3);
  });
});
