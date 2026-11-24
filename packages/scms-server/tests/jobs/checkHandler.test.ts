/* eslint-disable import/no-extraneous-dependencies */
/**
 * The CHECK job handler publishes the job's payload keys as Pub/Sub attributes for
 * the external CHECK worker, next to the `handshake`, `job_url` and `job_id` it sets itself. A
 * payload key never replaces one of those, so the handshake goes with this job's own `job_url`
 * and `job_id`.
 *
 * The handshake is a real token from the real signer; only the Pub/Sub send and the job-row write
 * are replaced.
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import {
  TEST_IDENTITY_ISSUER,
  caught,
  identityConfig,
  machine,
  memoryJobLookup,
  serializeArgs,
  testConfig,
  TEST_IDS,
  TEST_SECRETS,
  users,
} from '../../src/testing/index.js';
import { verifyHandshakeToken } from '../../src/backend/sign.handshake.server.js';

const startCheckProcessingService = vi.hoisted(() => vi.fn());
const dbStartJob = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => ({ users: [] as any[], jobs: [] as any[], failJobFind: false }));
const jobUpdate = vi.hoisted(() => vi.fn());

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => testConfig()),
}));
vi.mock('../../src/backend/jobs/processing/index.js', () => ({
  startCheckProcessingService,
}));
vi.mock('../../src/backend/jobs/handlers/db.server.js', () => ({
  dbStartJob,
}));
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        const found = db.users.find((u) => u.id === where?.id);
        if (!found) return null;
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { system_scopes, ...row } = found;
        return structuredClone(row);
      }),
    },
    systemRoleScope: { findUnique: vi.fn(async () => null) },
    job: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (db.failJobFind) throw new Error('connection terminated');
        const found = db.jobs.find((j) => j.id === where?.id);
        return found ? structuredClone(found) : null;
      }),
      update: jobUpdate,
    },
  })),
}));

const { checkHandler } = await import('../../src/backend/jobs/handlers/check.server.js');
const { JobCredentialRefused } = await import('../../src/backend/jobs/profiles/index.js');
const { peekTokenType, verifyJobToken } = await import('../../src/backend/machine-tokens/index.js');

const API_URL = 'https://scms.test/v1';
const JOB_ID = 'job-check-1';

const invoker = users.workViewer();

function ctx(overrides: Parameters<typeof testConfig>[0] = {}) {
  const config = testConfig(overrides);
  config.api.url = API_URL;
  return { $config: config } as any;
}

const SCOPED = { api: { machineTokenFormats: { jobs: { CHECK: 'scoped' } } } };

function setJob(invokedBy: string | null) {
  db.failJobFind = false;
  db.users = [invoker];
  db.jobs = [
    {
      id: JOB_ID,
      job_type: 'CHECK',
      invoked_by_id: invokedBy,
      status: JobStatus.QUEUED,
      token_version: 1,
    },
  ];
}

describe('checkHandler Pub/Sub attributes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setJob(invoker.id);
    startCheckProcessingService.mockResolvedValue('msg-1');
    dbStartJob.mockImplementation(async (data: unknown) => data);
  });

  test('CHECK payload cannot override handshake, job_url or job_id', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const payload = {
      handshake: 'evil',
      job_url: 'https://evil.test',
      job_id: 'x',
      foo: 'bar',
    };

    await checkHandler(ctx(), { id: JOB_ID, job_type: 'CHECK', payload } as any);

    expect(startCheckProcessingService).toHaveBeenCalledOnce();
    const [attributes, data] = startCheckProcessingService.mock.calls[0];
    expect(attributes.job_url).toBe(`${API_URL}/jobs/${JOB_ID}`);
    expect(attributes.job_id).toBe(JOB_ID);
    const claims = verifyHandshakeToken(
      attributes.handshake,
      TEST_SECRETS.handshakeIssuer,
      TEST_SECRETS.handshakeSecret,
    ) as Record<string, unknown>;
    expect(claims.jobId).toBe(JOB_ID);
    expect(claims.aud).toBe('CHECK');
    expect(attributes.foo).toBe('bar');
    // The message data's payload copy drops them too; the job row keeps
    // the payload as submitted
    expect(data).toEqual({ job_id: JOB_ID, job_type: 'CHECK', payload: { foo: 'bar' } });
    expect(dbStartJob).toHaveBeenCalledWith(expect.objectContaining({ id: JOB_ID, payload }));
    // The ignored keys are logged by name with the job id, never their values
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).toContain('handshake');
    expect(logged).toContain(JOB_ID);
    expect(logged).not.toContain('evil');
    warn.mockRestore();
  });

  test('a payload without reserved keys is published as before', async () => {
    await checkHandler(ctx(), {
      id: JOB_ID,
      job_type: 'CHECK',
      payload: { check: 'test-check', submission_version_id: 'sv-1' },
    } as any);

    const [attributes] = startCheckProcessingService.mock.calls[0];
    expect(Object.keys(attributes).sort()).toEqual(
      ['check', 'handshake', 'job_id', 'job_url', 'submission_version_id'].sort(),
    );
    expect(attributes.check).toBe('test-check');
    expect(attributes.submission_version_id).toBe('sv-1');
  });

  test('reserved keys are dropped whatever their case or separators, from attributes and data', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const payload = {
      Handshake: 'evil-1',
      HANDSHAKE: 'evil-2',
      JOB_URL: 'https://evil.test/1',
      jobUrl: 'https://evil.test/2',
      'job-url': 'https://evil.test/3',
      Job_Id: 'evil-job-1',
      jobid: 'evil-job-2',
      'JOB-ID': 'evil-job-3',
      check: 'test-check',
      jobUrlNote: 'kept: not a reserved name',
    };

    await checkHandler(ctx(), { id: JOB_ID, job_type: 'CHECK', payload } as any);

    const [attributes, data] = startCheckProcessingService.mock.calls[0];
    expect(Object.keys(attributes).sort()).toEqual(
      ['check', 'handshake', 'job_id', 'job_url', 'jobUrlNote'].sort(),
    );
    expect(attributes.job_url).toBe(`${API_URL}/jobs/${JOB_ID}`);
    expect(attributes.job_id).toBe(JOB_ID);
    expect(
      (
        verifyHandshakeToken(
          attributes.handshake,
          TEST_SECRETS.handshakeIssuer,
          TEST_SECRETS.handshakeSecret,
        ) as Record<string, unknown>
      ).jobId,
    ).toBe(JOB_ID);
    expect(data).toEqual({
      job_id: JOB_ID,
      job_type: 'CHECK',
      payload: { check: 'test-check', jobUrlNote: 'kept: not a reserved name' },
    });
    expect(JSON.stringify(startCheckProcessingService.mock.calls)).not.toContain('evil');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('evil');
    warn.mockRestore();
  });
});

/**
 * The CHECK handler mints through `issueJobCredential` with the core CHECK profile (job
 * `update` only, not renewable), from the job's database row. Under `scoped` a job with no
 * invoker, or one the service account invoked, cannot mint: the handler throws and publishes
 * nothing.
 */
describe('checkHandler credential', () => {
  const spies: ReturnType<typeof vi.spyOn>[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    setJob(invoker.id);
    startCheckProcessingService.mockResolvedValue('msg-1');
    dbStartJob.mockImplementation(async (data: unknown) => data);
    for (const level of ['log', 'info', 'warn', 'error'] as const) {
      spies.push(vi.spyOn(console, level).mockImplementation(() => undefined));
    }
  });

  afterEach(() => {
    spies.splice(0).forEach((spy) => spy.mockRestore());
  });

  test('legacy: the handshake attribute is a legacy handshake for the job (today)', async () => {
    await checkHandler(ctx(), { id: JOB_ID, job_type: 'CHECK', payload: {} } as any);
    const [attributes] = startCheckProcessingService.mock.calls[0];
    expect(peekTokenType(attributes.handshake)).toBe('legacy');
  });

  test('scoped: the handshake attribute is a job token with job update only, not renewable', async () => {
    await checkHandler(ctx(SCOPED), {
      id: JOB_ID,
      job_type: 'CHECK',
      payload: { check: 'test-check' },
    } as any);
    expect(startCheckProcessingService).toHaveBeenCalledOnce();
    const [attributes] = startCheckProcessingService.mock.calls[0];
    expect(attributes.job_url).toBe(`${API_URL}/jobs/${JOB_ID}`);
    expect(attributes.job_id).toBe(JOB_ID);
    expect(peekTokenType(attributes.handshake)).toBe('job');
    const verified = await verifyJobToken(attributes.handshake, await machine.keys(), {
      jobs: memoryJobLookup([
        { id: JOB_ID, job_type: 'CHECK', status: JobStatus.RUNNING, token_version: 1 },
      ]),
    });
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.claims.sub).toBe(invoker.id);
    expect(verified.claims.authorization_details).toEqual([
      { type: 'job', id: JOB_ID, actions: ['update'] },
    ]);
    // Not renewable: an hour, and the client name the CHECK profile gives
    expect(verified.claims.exp - verified.claims.iat).toBe(3600);
    const logged = spies.flatMap((spy) => spy.mock.calls.map(serializeArgs)).join('\n');
    expect(logged).not.toContain(attributes.handshake);
  });

  test('scoped: a CHECK job with no invoker fails with JobCredentialRefused and publishes nothing', async () => {
    setJob(null);
    const thrown = await caught(() =>
      checkHandler(ctx(SCOPED), { id: JOB_ID, job_type: 'CHECK', payload: {} } as any),
    );
    expect(thrown).toBeInstanceOf(JobCredentialRefused);
    expect(startCheckProcessingService).not.toHaveBeenCalled();
    expect(dbStartJob).not.toHaveBeenCalled();
  });

  test('scoped: a CHECK job the service account invoked is refused', async () => {
    setJob(TEST_IDS.serviceAccount);
    const thrown = await caught(() =>
      checkHandler(ctx(SCOPED), { id: JOB_ID, job_type: 'CHECK', payload: {} } as any),
    );
    expect(thrown).toBeInstanceOf(JobCredentialRefused);
    expect((thrown as InstanceType<typeof JobCredentialRefused>).reason).toBe('service_account');
    expect(startCheckProcessingService).not.toHaveBeenCalled();
  });

  test('scoped: the invoker comes from the job row, not the dispatch data', async () => {
    setJob(null);
    const thrown = await caught(() =>
      checkHandler(ctx(SCOPED), {
        id: JOB_ID,
        job_type: 'CHECK',
        invoked_by_id: invoker.id,
        payload: {},
      } as any),
    );
    expect(thrown).toBeInstanceOf(JobCredentialRefused);
    expect(startCheckProcessingService).not.toHaveBeenCalled();
  });

  test('scoped: reserved payload keys still cannot replace the token', async () => {
    await checkHandler(ctx(SCOPED), {
      id: JOB_ID,
      job_type: 'CHECK',
      payload: { handshake: 'evil', HANDSHAKE: 'evil-2', job_url: 'https://evil.test' },
    } as any);
    const [attributes] = startCheckProcessingService.mock.calls[0];
    expect(peekTokenType(attributes.handshake)).toBe('job');
    expect(attributes.job_url).toBe(`${API_URL}/jobs/${JOB_ID}`);
    expect(JSON.stringify(startCheckProcessingService.mock.calls)).not.toContain('evil');
  });
});

/**
 * CHECK builds its token attributes with `dispatchTokenAttributes`, after the payload
 * keys, so a payload can name neither `handshake` nor `tokenExchange`.
 */
describe('checkHandler dispatch', () => {
  const exchangeConfig = (mode: string) => ({
    api: {
      ...SCOPED.api,
      platformIdentity: identityConfig({
        workers: [
          {
            email: TEST_IDENTITY_ISSUER.workerEmail,
            sub: TEST_IDENTITY_ISSUER.workerSub,
            jobTypes: ['CHECK'],
          },
        ],
        dispatch: { CHECK: mode },
      }),
    },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    setJob(invoker.id);
    startCheckProcessingService.mockResolvedValue('msg-1');
    dbStartJob.mockImplementation(async (data: unknown) => data);
    jobUpdate.mockResolvedValue({});
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  test('bearer mode publishes the handshake, job_url and job_id attributes', async () => {
    await checkHandler(ctx(SCOPED), { id: JOB_ID, job_type: 'CHECK', payload: {} } as any);
    const [attributes] = startCheckProcessingService.mock.calls[0];
    expect(Object.keys(attributes)).toEqual(['handshake', 'job_url', 'job_id']);
    expect(jobUpdate).not.toHaveBeenCalled();
  });

  test('exchange mode publishes no handshake attribute', async () => {
    await checkHandler(ctx(exchangeConfig('exchange')), {
      id: JOB_ID,
      job_type: 'CHECK',
      payload: { check: 'test-check' },
    } as any);
    const [attributes] = startCheckProcessingService.mock.calls[0];
    expect(attributes).toEqual({
      check: 'test-check',
      tokenExchange: 'v1',
      tokenExchangeNonce: expect.any(String),
      job_url: `${API_URL}/jobs/${JOB_ID}`,
      job_id: JOB_ID,
    });
    const [{ data }] = jobUpdate.mock.calls[0];
    expect(data.token_details).toEqual({
      ver: 1,
      authorization_details: [{ type: 'job', id: JOB_ID, actions: ['update'] }],
      nonce_sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  });

  test('both mode publishes both', async () => {
    await checkHandler(ctx(exchangeConfig('both')), {
      id: JOB_ID,
      job_type: 'CHECK',
      payload: {},
    } as any);
    const [attributes] = startCheckProcessingService.mock.calls[0];
    expect(attributes.tokenExchange).toBe('v1');
    expect(peekTokenType(attributes.handshake)).toBe('job');
  });

  test('a database error reading the job row keeps the 422 "Unable to publish" answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (const config of [ctx(), ctx(SCOPED), ctx(exchangeConfig('exchange'))]) {
      db.failJobFind = true;
      const thrown = await caught(() =>
        checkHandler(config, { id: JOB_ID, job_type: 'CHECK', payload: {} } as any),
      );
      expect(thrown).toBeInstanceOf(Response);
      expect((thrown as Response).status).toBe(422);
      expect((thrown as Response).statusText).toBe('Unable to publish job to pub/sub');
    }
    expect(startCheckProcessingService).not.toHaveBeenCalled();
  });

  test('a database error writing token_details keeps the 422 answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    jobUpdate.mockRejectedValue(new Error('connection terminated'));
    const thrown = await caught(() =>
      checkHandler(ctx(exchangeConfig('exchange')), {
        id: JOB_ID,
        job_type: 'CHECK',
        payload: {},
      } as any),
    );
    expect((thrown as Response).status).toBe(422);
    expect(startCheckProcessingService).not.toHaveBeenCalled();
  });

  test('a scoped refusal still fails the job with JobCredentialRefused, not 422', async () => {
    setJob(null);
    const thrown = await caught(() =>
      checkHandler(ctx(exchangeConfig('exchange')), {
        id: JOB_ID,
        job_type: 'CHECK',
        payload: {},
      } as any),
    );
    expect(thrown).toBeInstanceOf(JobCredentialRefused);
  });

  test('a payload key tokenExchange is dropped in every mode', async () => {
    await checkHandler(ctx(), {
      id: JOB_ID,
      job_type: 'CHECK',
      payload: {
        tokenExchange: 'v1',
        TOKEN_EXCHANGE: 'v1',
        tokenExchangeNonce: 'chosen',
        token_exchange_nonce: 'chosen',
        check: 'test-check',
      },
    } as any);
    const [attributes, data] = startCheckProcessingService.mock.calls[0];
    expect(attributes).not.toHaveProperty('tokenExchange');
    expect(attributes).not.toHaveProperty('TOKEN_EXCHANGE');
    // Nor can it choose the exchange nonce
    expect(attributes).not.toHaveProperty('tokenExchangeNonce');
    expect(attributes).not.toHaveProperty('token_exchange_nonce');
    expect(data.payload).toEqual({ check: 'test-check' });
  });
});
