/* eslint-disable import/no-extraneous-dependencies */
/**
 * `issueJobCredential`, the one function handlers mint a worker's credential with. It
 * follows the job type's format flag (`api.machineTokenFormats.jobs`, default `legacy`), checks
 * delegation in both formats (under `legacy` a refusal is one `[job-delegation] would refuse`
 * line and the legacy handshake is minted; under `scoped` it throws), and refuses the service
 * account as the invoker under `scoped`. The invoker and the job type come from the job's
 * database row, never from the caller's input alone.
 *
 * Mocked: the database (`fakePrisma`) and the delegation facts loader (`memoryDelegationFacts`).
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ProfileJob } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';
import {
  FIXTURE_WORKS,
  TEST_IDS,
  TEST_SECRETS,
  caught,
  fakePrisma,
  machine,
  memoryDelegationFacts,
  routeCtx,
  serializeArgs,
  testTokenProfile,
  users,
  type DeepPartial,
  type FixtureJobRow,
  type FixtureUser,
} from '../../src/testing/index.js';

const state = vi.hoisted(() => ({
  prisma: undefined as any,
  facts: undefined as any,
  factsOpts: undefined as any,
}));

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => state.prisma),
}));
vi.mock('../../src/backend/jobs/profiles/delegationFacts.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbDelegationFacts: (opts: unknown) => {
    state.factsOpts = opts;
    return state.facts;
  },
}));

import {
  CORE_TOKEN_PROFILES,
  JobCredentialRefused,
  assertJobMayDelegate,
  issueJobCredential,
} from '../../src/backend/jobs/profiles/index.js';
import {
  MachineTokensNotConfigured,
  peekTokenType,
  verifyJobToken,
} from '../../src/backend/machine-tokens/index.js';
import { verifyHandshakeToken } from '../../src/backend/sign.handshake.server.js';
import type { Context } from '../../src/backend/context.server.js';

const WORK = FIXTURE_WORKS.mine.id;
const owner = users.workOwner();
const viewer = users.workViewer();
const serviceAccount = users.serviceAccount();

const CONVERTER_JOB: ProfileJob = {
  id: 'job-1',
  type: 'CONVERTER_TASK',
  invokedBy: owner.id,
  workId: WORK,
  workVersionId: 'wv-1',
};

function jobRow(job: ProfileJob, extra: Partial<FixtureJobRow> = {}): FixtureJobRow {
  return {
    id: job.id,
    job_type: job.type,
    invoked_by_id: job.invokedBy,
    status: JobStatus.QUEUED,
    token_version: 1,
    ...extra,
  };
}

function setDb(opts: { users?: FixtureUser[]; jobs?: FixtureJobRow[] } = {}) {
  state.prisma = fakePrisma({
    users: opts.users ?? [owner, viewer, serviceAccount],
    jobs: opts.jobs ?? [jobRow(CONVERTER_JOB)],
  });
}

function ctxFor(config: DeepPartial<AppConfig> = {}): Context {
  return routeCtx({ config }) as unknown as Context;
}

const SCOPED = {
  api: { machineTokenFormats: { jobs: { CONVERTER_TASK: 'scoped', CHECK: 'scoped' } } },
};

const spies: ReturnType<typeof vi.spyOn>[] = [];

function lines(): string[] {
  return spies.flatMap((spy) => spy.mock.calls.map(serializeArgs));
}

function delegationLines(): string[] {
  return lines().filter((line) => line.startsWith('[job-delegation]'));
}

beforeEach(() => {
  setDb();
  state.facts = memoryDelegationFacts({ workVersions: { 'wv-1': WORK } });
  for (const level of ['log', 'info', 'warn', 'error'] as const) {
    spies.push(vi.spyOn(console, level).mockImplementation(() => undefined));
  }
});

afterEach(() => {
  spies.splice(0).forEach((spy) => spy.mockRestore());
});

describe('legacy (the default)', () => {
  test('legacy: mints a legacy handshake with the given expiry', async () => {
    const legacyExpiry = Math.floor(Date.now() / 1000) + 1234;
    const issued = await issueJobCredential(
      ctxFor(),
      CONVERTER_JOB,
      CORE_TOKEN_PROFILES.CONVERTER_TASK,
      { legacyExpiry },
    );
    expect(issued.format).toBe('legacy');
    expect(issued.jti).toBeUndefined();
    expect(issued.expiresAt).toBe(legacyExpiry);
    expect(peekTokenType(issued.token)).toBe('legacy');
    const claims = verifyHandshakeToken(
      issued.token,
      TEST_SECRETS.handshakeIssuer,
      TEST_SECRETS.handshakeSecret,
    ) as Record<string, unknown>;
    expect(claims).toMatchObject({ aud: 'CONVERTER_TASK', jobId: 'job-1', exp: legacyExpiry });
    expect(delegationLines()).toEqual([]);
  });

  test('legacy: without an expiry the handshake lives an hour, as createHandshakeToken', async () => {
    const before = Math.floor(Date.now() / 1000);
    const issued = await issueJobCredential(
      ctxFor(),
      CONVERTER_JOB,
      CORE_TOKEN_PROFILES.CONVERTER_TASK,
    );
    expect(issued.expiresAt).toBeGreaterThanOrEqual(before + 3600);
    expect(issued.expiresAt).toBeLessThanOrEqual(before + 3602);
  });

  test('legacy: the same refusal writes one [job-delegation] line and still mints', async () => {
    const job = { ...CONVERTER_JOB, invokedBy: viewer.id };
    setDb({ jobs: [jobRow(job)] });
    const issued = await issueJobCredential(ctxFor(), job, CORE_TOKEN_PROFILES.CONVERTER_TASK);
    expect(issued.format).toBe('legacy');
    expect(peekTokenType(issued.token)).toBe('legacy');
    expect(delegationLines()).toHaveLength(1);
    const [line] = delegationLines();
    expect(line).toContain('would refuse');
    expect(line).toContain('job-1');
    expect(line).toContain('CONVERTER_TASK');
    expect(line).toContain('delegation');
  });

  test('legacy: the service account as invoker is one line, and still mints', async () => {
    const job = { ...CONVERTER_JOB, invokedBy: TEST_IDS.serviceAccount };
    setDb({ jobs: [jobRow(job)] });
    const issued = await issueJobCredential(ctxFor(), job, CORE_TOKEN_PROFILES.CONVERTER_TASK);
    expect(issued.format).toBe('legacy');
    expect(delegationLines()).toHaveLength(1);
    expect(delegationLines()[0]).toContain('service_account');
  });

  test('legacy: an error while checking delegation never stops the mint', async () => {
    state.facts = {
      workOfWorkVersion: async () => {
        throw new Error('database down');
      },
    };
    const issued = await issueJobCredential(
      ctxFor(),
      CONVERTER_JOB,
      CORE_TOKEN_PROFILES.CONVERTER_TASK,
    );
    expect(issued.format).toBe('legacy');
    expect(lines().some((line) => line.startsWith('[job-delegation] error'))).toBe(true);
  });
});

describe('scoped', () => {
  test("scoped: mints a job token whose ver is the row's token_version", async () => {
    setDb({ jobs: [jobRow(CONVERTER_JOB, { token_version: 3 })] });
    const issued = await issueJobCredential(
      ctxFor(SCOPED),
      CONVERTER_JOB,
      CORE_TOKEN_PROFILES.CONVERTER_TASK,
    );
    expect(issued.format).toBe('scoped');
    expect(peekTokenType(issued.token)).toBe('job');
    const keys = await machine.keys();
    const verified = await verifyJobToken(issued.token, keys, {
      jobs: {
        find: async () => ({
          id: 'job-1',
          job_type: 'CONVERTER_TASK',
          status: JobStatus.RUNNING,
          token_version: 3,
        }),
      },
    });
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.claims.ver).toBe(3);
    expect(verified.claims.sub).toBe(owner.id);
    expect(issued.jti).toBe(verified.claims.jti);
    expect(issued.expiresAt).toBe(verified.claims.exp);
  });

  test('scoped: a work owner delegates CONVERTER_TASK', async () => {
    const issued = await issueJobCredential(
      ctxFor(SCOPED),
      CONVERTER_JOB,
      CORE_TOKEN_PROFILES.CONVERTER_TASK,
    );
    const payload = JSON.parse(Buffer.from(issued.token.split('.')[1], 'base64url').toString());
    expect(payload.authorization_details).toContainEqual({
      type: 'work_version',
      id: 'wv-1',
      actions: ['files:write', 'contains:write'],
    });
    expect(lines().filter((line) => line.startsWith('[job-token] minted'))).toHaveLength(1);
    expect(lines().find((line) => line.startsWith('[job-token] minted'))).toContain(issued.jti);
  });

  test('scoped: a work viewer cannot delegate CONVERTER_TASK', async () => {
    const job = { ...CONVERTER_JOB, invokedBy: viewer.id };
    setDb({ jobs: [jobRow(job)] });
    const thrown = await caught(() =>
      issueJobCredential(ctxFor(SCOPED), job, CORE_TOKEN_PROFILES.CONVERTER_TASK),
    );
    expect(thrown).toBeInstanceOf(JobCredentialRefused);
    expect((thrown as JobCredentialRefused).reason).toBe('delegation');
    expect((thrown as Error).message).toContain('work:update');
  });

  test('scoped: invokedBy = service account is refused for every profile, job-only included', async () => {
    for (const [type, profile] of Object.entries(CORE_TOKEN_PROFILES)) {
      const job: ProfileJob = { id: `job-${type}`, type, invokedBy: TEST_IDS.serviceAccount };
      setDb({ jobs: [jobRow(job)] });
      const thrown = await caught(() => issueJobCredential(ctxFor(SCOPED), job, profile));
      expect(thrown, type).toBeInstanceOf(JobCredentialRefused);
      expect((thrown as JobCredentialRefused).reason, type).toBe('service_account');
    }
  });

  test('scoped: a disabled, pending or not-yet-approved invoker who still holds the work role is refused', async () => {
    for (const inactive of [
      { ...users.workOwner(), disabled: true },
      { ...users.workOwner(), pending: true },
      { ...users.workOwner(), ready_for_approval: true },
    ]) {
      const job = { ...CONVERTER_JOB, invokedBy: inactive.id };
      setDb({ users: [inactive, serviceAccount], jobs: [jobRow(job)] });
      const thrown = await caught(() =>
        issueJobCredential(ctxFor(SCOPED), job, CORE_TOKEN_PROFILES.CONVERTER_TASK),
      );
      expect(thrown).toBeInstanceOf(JobCredentialRefused);
      expect((thrown as JobCredentialRefused).reason).toBe('invoker_inactive');
    }
  });

  test('scoped: a disabled invoker cannot delegate even a job-only profile', async () => {
    const inactive = { ...users.user(), disabled: true };
    const job: ProfileJob = { id: 'job-check', type: 'CHECK', invokedBy: inactive.id };
    setDb({ users: [inactive], jobs: [jobRow(job)] });
    const thrown = await caught(() =>
      issueJobCredential(ctxFor(SCOPED), job, CORE_TOKEN_PROFILES.CHECK),
    );
    expect((thrown as JobCredentialRefused).reason).toBe('invoker_inactive');
  });

  test('assertJobMayDelegate refuses a disabled, pending or not-yet-approved invoker', async () => {
    for (const inactive of [
      { ...users.workOwner(), disabled: true },
      { ...users.workOwner(), pending: true },
      { ...users.workOwner(), ready_for_approval: true },
    ]) {
      const job = { ...CONVERTER_JOB, invokedBy: inactive.id };
      setDb({ users: [inactive], jobs: [jobRow(job)] });
      const thrown = await caught(() =>
        assertJobMayDelegate(ctxFor(SCOPED), job, CORE_TOKEN_PROFILES.CONVERTER_TASK),
      );
      expect((thrown as JobCredentialRefused).reason).toBe('invoker_inactive');
    }
  });

  test('legacy: a disabled invoker is one would-refuse line, and still mints as before', async () => {
    const inactive = { ...users.workOwner(), disabled: true };
    const job = { ...CONVERTER_JOB, invokedBy: inactive.id };
    setDb({ users: [inactive], jobs: [jobRow(job)] });
    const issued = await issueJobCredential(ctxFor(), job, CORE_TOKEN_PROFILES.CONVERTER_TASK);
    expect(issued.format).toBe('legacy');
    expect(delegationLines()).toHaveLength(1);
    expect(delegationLines()[0]).toContain('invoker_inactive');
  });

  test("delegation compares an upload's cdn by the bucket the config's knownBucketInfoMap says it serves", async () => {
    const config = {
      ...SCOPED,
      api: {
        ...SCOPED.api,
        knownBucketInfoMap: {
          prv: { cdn: 'https://prv.scms.test/' },
          pub: { cdn: 'https://pub.scms.test/' },
        },
      },
    } as DeepPartial<AppConfig>;
    await issueJobCredential(ctxFor(config), CONVERTER_JOB, CORE_TOKEN_PROFILES.CONVERTER_TASK);
    const bucketOf = state.factsOpts?.bucketOf as (cdn: string) => string | null;
    expect(bucketOf).toBeTypeOf('function');
    expect(bucketOf('https://prv.scms.test')).toBe('prv');
    expect(bucketOf('https://prv.scms.test/')).toBe('prv');
    expect(bucketOf('https://pub.scms.test/')).toBe('pub');
    expect(bucketOf('https://elsewhere.test/')).toBeNull();
  });

  test('scoped: a job-only profile needs no work grant: any person may delegate it', async () => {
    const job: ProfileJob = { id: 'job-check', type: 'CHECK', invokedBy: viewer.id };
    setDb({ jobs: [jobRow(job)] });
    const issued = await issueJobCredential(ctxFor(SCOPED), job, CORE_TOKEN_PROFILES.CHECK);
    expect(issued.format).toBe('scoped');
  });

  test("scoped: an invoker or type that differs from the job's row is refused", async () => {
    setDb({ jobs: [jobRow(CONVERTER_JOB, { invoked_by_id: viewer.id })] });
    const mismatch = await caught(() =>
      issueJobCredential(ctxFor(SCOPED), CONVERTER_JOB, CORE_TOKEN_PROFILES.CONVERTER_TASK),
    );
    expect((mismatch as JobCredentialRefused).reason).toBe('job_mismatch');
    setDb({ jobs: [] });
    const missing = await caught(() =>
      issueJobCredential(ctxFor(SCOPED), CONVERTER_JOB, CORE_TOKEN_PROFILES.CONVERTER_TASK),
    );
    expect((missing as JobCredentialRefused).reason).toBe('job_mismatch');
  });

  test('legacy: a job row mismatch is one line, and still mints', async () => {
    setDb({ jobs: [jobRow(CONVERTER_JOB, { invoked_by_id: viewer.id })] });
    const issued = await issueJobCredential(
      ctxFor(),
      CONVERTER_JOB,
      CORE_TOKEN_PROFILES.CONVERTER_TASK,
    );
    expect(issued.format).toBe('legacy');
    expect(delegationLines()).toHaveLength(1);
    expect(delegationLines()[0]).toContain('job_mismatch');
  });

  test('scoped without api.machineTokens throws MachineTokensNotConfigured', async () => {
    const thrown = await caught(() =>
      issueJobCredential(
        ctxFor({ ...SCOPED, api: { ...SCOPED.api, machineTokens: undefined } }),
        CONVERTER_JOB,
        CORE_TOKEN_PROFILES.CONVERTER_TASK,
      ),
    );
    expect(thrown).toBeInstanceOf(MachineTokensNotConfigured);
  });

  test('an extension type set to scoped mints with the profile it is given', async () => {
    const profile = testTokenProfile('TEST_EXTENSION_JOB');
    const job: ProfileJob = { id: 'job-ext', type: 'TEST_EXTENSION_JOB', invokedBy: owner.id };
    setDb({ jobs: [jobRow(job)] });
    const issued = await issueJobCredential(
      ctxFor({ api: { machineTokenFormats: { jobs: { TEST_EXTENSION_JOB: 'scoped' } } } }),
      job,
      profile,
    );
    expect(issued.format).toBe('scoped');
  });
});

describe('refusals in every format', () => {
  test('a profile for another job type is refused', async () => {
    for (const config of [{}, SCOPED]) {
      const thrown = await caught(() =>
        issueJobCredential(ctxFor(config), CONVERTER_JOB, CORE_TOKEN_PROFILES.CHECK),
      );
      expect((thrown as JobCredentialRefused).reason).toBe('profile_mismatch');
    }
  });

  test('no profile is refused', async () => {
    for (const config of [{}, SCOPED]) {
      const thrown = await caught(() => issueJobCredential(ctxFor(config), CONVERTER_JOB, null));
      expect((thrown as JobCredentialRefused).reason).toBe('no_profile');
    }
  });

  test('never logs the token', async () => {
    const tokens = [
      (await issueJobCredential(ctxFor(), CONVERTER_JOB, CORE_TOKEN_PROFILES.CONVERTER_TASK)).token,
      (await issueJobCredential(ctxFor(SCOPED), CONVERTER_JOB, CORE_TOKEN_PROFILES.CONVERTER_TASK))
        .token,
    ];
    for (const token of tokens) for (const line of lines()) expect(line).not.toContain(token);
  });
});
