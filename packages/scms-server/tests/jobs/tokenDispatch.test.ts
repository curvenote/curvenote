/* eslint-disable import/no-extraneous-dependencies */
/**
 * How a worker job's credential travels. `tokenDispatchMode` reads
 * `api.platformIdentity.dispatch[type]`: `bearer` (the default, today: the `handshake` attribute),
 * `both` (the handshake and `tokenExchange: 'v1'`) or `exchange` (`tokenExchange` only, no bearer
 * anywhere). A configured `both` or `exchange` reads `bearer` unless platform identity is on, the
 * type's job token format is `scoped`, and some worker rule lists the type.
 *
 * `dispatchTokenAttributes` builds the attributes. In `both` and `exchange` it first checks the
 * invoker may delegate the profile (as a scoped mint does) and writes `Job.token_details`: the
 * profile's details for this job and the job's `token_version` at dispatch, which an exchange mints
 * from. In `exchange` the bearer minter is never called.
 *
 * Mocked: the database and the delegation facts loader. Users, profiles and delegation are real.
 */
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import {
  FIXTURE_WORKS,
  caught,
  identityConfig,
  memoryDelegationFacts,
  routeCtx,
  users,
  type DeepPartial,
} from '../../src/testing/index.js';

const state = vi.hoisted(() => ({
  users: [] as any[],
  jobs: [] as any[],
  facts: undefined as any,
  calls: [] as string[],
}));
const jobUpdate = vi.hoisted(() => vi.fn());

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        const found = state.users.find((u) => u.id === where?.id);
        if (!found) return null;
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { system_scopes, ...row } = found;
        return structuredClone(row);
      }),
    },
    systemRoleScope: { findUnique: vi.fn(async () => null) },
    job: {
      findUnique: vi.fn(async ({ where }: any) => {
        const found = state.jobs.find((j) => j.id === where?.id);
        return found ? structuredClone(found) : null;
      }),
      update: jobUpdate,
    },
  })),
}));
vi.mock('../../src/backend/jobs/profiles/delegationFacts.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbDelegationFacts: () => state.facts,
}));

const { dispatchTokenAttributes, tokenDispatchMode, resetTokenDispatchWarnings } =
  await import('../../src/backend/jobs/tokenExchange/index.js');
const { CORE_TOKEN_PROFILES, JobCredentialRefused } =
  await import('../../src/backend/jobs/profiles/index.js');

const WORK = FIXTURE_WORKS.mine.id;
const WV = '0190c3a4-0000-7000-8000-0000000000a1';
const CDN = 'https://prv.scms.test/';
const CDN_KEY = '0190c3a4-0000-7000-8000-0000000000b1';
const JOB_ID = 'job-convert-1';

const owner = users.workOwner();
const viewer = users.workViewer();

const PROFILE_JOB = {
  id: JOB_ID,
  type: 'CONVERTER_TASK',
  invokedBy: owner.id,
  workId: WORK,
  workVersionId: WV,
  upload: { cdn: CDN, keyPrefix: CDN_KEY },
};

function withDispatch(
  mode: string | undefined,
  opts: { scoped?: boolean; identity?: Record<string, unknown> | null } = {},
): DeepPartial<AppConfig> {
  return {
    api: {
      ...(opts.scoped === false
        ? {}
        : { machineTokenFormats: { jobs: { CONVERTER_TASK: 'scoped', CHECK: 'scoped' } } }),
      ...(opts.identity === null
        ? {}
        : {
            platformIdentity: identityConfig({
              ...(mode ? { dispatch: { CONVERTER_TASK: mode, CHECK: mode } } : {}),
              ...opts.identity,
            }),
          }),
    },
  } as DeepPartial<AppConfig>;
}

function ctxWith(config: DeepPartial<AppConfig>) {
  return routeCtx({ user: owner, config }) as any;
}

function dispatch(config: DeepPartial<AppConfig>, mintBearer = vi.fn(async () => 'bearer-token')) {
  return {
    mintBearer,
    result: dispatchTokenAttributes({
      ctx: ctxWith(config),
      extensionJobs: [],
      profile: CORE_TOKEN_PROFILES.CONVERTER_TASK,
      profileJob: PROFILE_JOB,
      mintBearer,
    }),
  };
}

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  resetTokenDispatchWarnings();
  state.calls = [];
  state.users = [owner, viewer];
  state.jobs = [
    {
      id: JOB_ID,
      job_type: 'CONVERTER_TASK',
      invoked_by_id: owner.id,
      status: JobStatus.QUEUED,
      token_version: 3,
    },
  ];
  state.facts = memoryDelegationFacts({
    workVersions: { [WV]: WORK },
    uploads: [{ cdn: CDN, cdnKey: CDN_KEY, workId: WORK }],
  });
  jobUpdate.mockImplementation(async () => {
    state.calls.push('write token_details');
    return {};
  });
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

describe('tokenDispatchMode', () => {
  test('default config: every job type is bearer', () => {
    const config = ctxWith({}).$config;
    for (const type of ['CONVERTER_TASK', 'CHECK', 'PUBLISH', 'SOME_EXTENSION_TYPE']) {
      expect(tokenDispatchMode(config, type, [])).toBe('bearer');
    }
    expect(warn).not.toHaveBeenCalled();
  });

  test('both and exchange when identity is on, the type is scoped and a worker lists it', () => {
    expect(tokenDispatchMode(ctxWith(withDispatch('both')).$config, 'CONVERTER_TASK', [])).toBe(
      'both',
    );
    expect(tokenDispatchMode(ctxWith(withDispatch('exchange')).$config, 'CONVERTER_TASK', [])).toBe(
      'exchange',
    );
  });

  test('an unknown mode reads bearer', () => {
    expect(tokenDispatchMode(ctxWith(withDispatch('push')).$config, 'CONVERTER_TASK', [])).toBe(
      'bearer',
    );
  });

  test('exchange configured but the type is legacy format → bearer and one warning', () => {
    const config = ctxWith(withDispatch('exchange', { scoped: false })).$config;
    expect(tokenDispatchMode(config, 'CONVERTER_TASK', [])).toBe('bearer');
    expect(tokenDispatchMode(config, 'CONVERTER_TASK', [])).toBe('bearer');
    const lines = warn.mock.calls.map((args) => String(args[0]));
    expect(lines.filter((line) => line.includes('CONVERTER_TASK'))).toHaveLength(1);
  });

  test('exchange configured and no worker lists the type → bearer', () => {
    // The test identity config lists CONVERTER_TASK only
    expect(tokenDispatchMode(ctxWith(withDispatch('exchange')).$config, 'CHECK', [])).toBe(
      'bearer',
    );
  });

  test('exchange configured with platform identity off → bearer', () => {
    const config = ctxWith(withDispatch('exchange', { identity: { workers: [] } })).$config;
    expect(tokenDispatchMode(config, 'CONVERTER_TASK', [])).toBe('bearer');
  });

  test('an invalid platform identity config reads bearer and warns, never throws', () => {
    const config = ctxWith(withDispatch('exchange', { identity: { jwksUri: 'http://x' } })).$config;
    expect(tokenDispatchMode(config, 'CONVERTER_TASK', [])).toBe('bearer');
    expect(warn).toHaveBeenCalled();
  });
});

describe('dispatchTokenAttributes', () => {
  test('bearer mode: attributes { handshake }, token_details not written', async () => {
    const { result, mintBearer } = dispatch({});
    expect(await result).toEqual({ handshake: 'bearer-token' });
    expect(Object.keys(await result)).toEqual(['handshake']);
    expect(mintBearer).toHaveBeenCalledOnce();
    expect(jobUpdate).not.toHaveBeenCalled();
  });

  test("both mode: { handshake, tokenExchange: 'v1' }, token_details written before mintBearer", async () => {
    const mintBearer = vi.fn(async () => {
      state.calls.push('mint bearer');
      return 'bearer-token';
    });
    const { result } = dispatch(withDispatch('both'), mintBearer);
    expect(await result).toEqual({
      handshake: 'bearer-token',
      tokenExchange: 'v1',
      tokenExchangeNonce: expect.any(String),
    });
    expect(state.calls).toEqual(['write token_details', 'mint bearer']);
  });

  test("exchange mode: { tokenExchange: 'v1' } only; mintBearer never called", async () => {
    const { result, mintBearer } = dispatch(withDispatch('exchange'));
    const attributes = await result;
    expect(attributes).toEqual({ tokenExchange: 'v1', tokenExchangeNonce: expect.any(String) });
    expect(attributes).not.toHaveProperty('handshake');
    expect(mintBearer).not.toHaveBeenCalled();
  });

  test("token_details is profile.details(profileJob) at the job's token_version", async () => {
    await dispatch(withDispatch('exchange')).result;
    expect(jobUpdate).toHaveBeenCalledOnce();
    const [{ where, data }] = jobUpdate.mock.calls[0];
    expect(where).toEqual({ id: JOB_ID });
    expect(Object.keys(data)).toEqual(['token_details']);
    expect(data.token_details).toEqual({
      ver: 3,
      authorization_details: CORE_TOKEN_PROFILES.CONVERTER_TASK.details(PROFILE_JOB),
      nonce_sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  });

  test('both and exchange store the nonce hashed (SHA-256) and publish the nonce itself, never stored', async () => {
    for (const mode of ['both', 'exchange']) {
      jobUpdate.mockClear();
      const attributes = await dispatch(withDispatch(mode)).result;
      const nonce = attributes.tokenExchangeNonce!;
      expect(nonce, mode).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const [{ data }] = jobUpdate.mock.calls[0];
      expect(data.token_details.nonce_sha256).toBe(
        createHash('sha256').update(nonce).digest('hex'),
      );
      expect(JSON.stringify(data)).not.toContain(nonce);
    }
  });

  test('each dispatch gets a new nonce', async () => {
    const first = await dispatch(withDispatch('exchange')).result;
    const second = await dispatch(withDispatch('exchange')).result;
    expect(first.tokenExchangeNonce).not.toBe(second.tokenExchangeNonce);
  });

  test('the dispatch log line carries no nonce', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const attributes = await dispatch(withDispatch('both')).result;
    expect(JSON.stringify(info.mock.calls)).not.toContain(attributes.tokenExchangeNonce);
  });

  test('bearer mode publishes no nonce', async () => {
    expect(await dispatch({}).result).not.toHaveProperty('tokenExchangeNonce');
  });

  test('exchange mode: an invoker who may not delegate the profile is refused and nothing is written', async () => {
    state.jobs[0].invoked_by_id = viewer.id;
    const mintBearer = vi.fn(async () => 'bearer-token');
    const thrown = await caught(() =>
      dispatchTokenAttributes({
        ctx: ctxWith(withDispatch('exchange')),
        extensionJobs: [],
        profile: CORE_TOKEN_PROFILES.CONVERTER_TASK,
        profileJob: { ...PROFILE_JOB, invokedBy: viewer.id },
        mintBearer,
      }),
    );
    expect(thrown).toBeInstanceOf(JobCredentialRefused);
    expect(jobUpdate).not.toHaveBeenCalled();
    expect(mintBearer).not.toHaveBeenCalled();
  });

  test('exchange mode: a profile for another job type is refused', async () => {
    const thrown = await caught(() =>
      dispatchTokenAttributes({
        ctx: ctxWith(withDispatch('exchange')),
        extensionJobs: [],
        profile: CORE_TOKEN_PROFILES.CHECK,
        profileJob: PROFILE_JOB,
        mintBearer: vi.fn(async () => 'bearer-token'),
      }),
    );
    expect(thrown).toBeInstanceOf(JobCredentialRefused);
    expect(jobUpdate).not.toHaveBeenCalled();
  });
});
