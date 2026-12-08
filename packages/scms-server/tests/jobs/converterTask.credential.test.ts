/* eslint-disable import/no-extraneous-dependencies */
/**
 * The CONVERTER_TASK handler mints its worker's credential with `issueJobCredential`
 * and the core CONVERTER_TASK profile, from a `ProfileJob` built from database rows only
 * (`converterProfileJob`: the job row and the work version row, never the payload).
 *
 * Under `legacy` (the default) the Pub/Sub attributes carry the legacy handshake as before. Under
 * `scoped` they carry a job token whose details are the profile's for this job: `update` on the
 * job, files and contains on the work version, and stage and commit under the version's `cdn_key/`.
 * A delegation refusal under `scoped` fails the job: the handler throws, so the
 * runner marks it FAILED with the message, and nothing is published.
 *
 * Mocked: the database, the delegation facts loader, the Pub/Sub publish, file signing and the job
 * row write. The tokens are real, from the real minters.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import {
  FIXTURE_WORKS,
  TEST_SECRETS,
  caught,
  machine,
  memoryDelegationFacts,
  memoryJobLookup,
  routeCtx,
  serializeArgs,
  users,
  identityConfig,
  type DeepPartial,
  type FixtureUser,
} from '../../src/testing/index.js';

const state = vi.hoisted(() => ({
  users: [] as any[],
  jobs: [] as any[],
  workVersions: [] as any[],
  facts: undefined as any,
}));

const startConverterService = vi.hoisted(() => vi.fn());
const dbUpdateJob = vi.hoisted(() => vi.fn());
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
    workVersion: {
      findUnique: vi.fn(async ({ where }: any) => {
        const found = state.workVersions.find((v) => v.id === where?.id);
        return found ? structuredClone(found) : null;
      }),
    },
    linkedJob: {
      findFirst: vi.fn(async () => ({ id: 'link-1' })),
      create: vi.fn(async () => ({ id: 'link-1' })),
    },
  })),
}));
vi.mock('../../src/backend/jobs/profiles/delegationFacts.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbDelegationFacts: () => state.facts,
}));
vi.mock('../../src/backend/jobs/processing/index.js', () => ({
  startConverterService,
  startCheckProcessingService: vi.fn(),
}));
vi.mock('../../src/backend/files-metadata.server.js', () => ({
  signFilesInMetadata: vi.fn(async (metadata: unknown) => metadata),
}));
vi.mock('../../src/backend/jobs/handlers/db.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbUpdateJob,
}));

import {
  converterProfileJob,
  converterTaskHandler,
} from '../../src/backend/jobs/handlers/converter-task.server.js';
import { JobCredentialRefused } from '../../src/backend/jobs/profiles/index.js';
import { peekTokenType, verifyJobToken } from '../../src/backend/machine-tokens/index.js';
import { verifyHandshakeToken } from '../../src/backend/sign.handshake.server.js';

const WORK = FIXTURE_WORKS.mine.id;
const WV = '0190c3a4-0000-7000-8000-0000000000a1';
const CDN = 'https://prv.scms.test/';
const CDN_KEY = '0190c3a4-0000-7000-8000-0000000000b1';
const JOB_ID = 'job-convert-1';
const API_URL = 'https://scms.test/v1';

const owner = users.workOwner();
const viewer = users.workViewer();

const SCOPED = { api: { machineTokenFormats: { jobs: { CONVERTER_TASK: 'scoped' } } } };

function workVersionRow(extra: Record<string, unknown> = {}) {
  const now = new Date().toISOString();
  return {
    id: WV,
    work_id: WORK,
    date_created: now,
    date_modified: now,
    draft: false,
    cdn: CDN,
    cdn_key: CDN_KEY,
    title: 'A paper',
    description: null,
    authors: [],
    author_details: [],
    date: null,
    doi: null,
    canonical: null,
    metadata: { files: {} },
    occ: 0,
    ...extra,
  };
}

function jobRowFor(invoker: string | null) {
  return {
    id: JOB_ID,
    job_type: 'CONVERTER_TASK',
    invoked_by_id: invoker,
    status: JobStatus.QUEUED,
    token_version: 1,
    date_created: new Date().toISOString(),
    payload: { work_version_id: WV },
  };
}

function setDb(invoker: FixtureUser | null, workVersion = workVersionRow()) {
  state.users = [owner, viewer];
  state.jobs = [jobRowFor(invoker?.id ?? null)];
  state.workVersions = [workVersion];
}

/** The context runHandler gives the handler: the invoker as the user. */
function ctxFor(user: FixtureUser | undefined, config: DeepPartial<AppConfig> = {}) {
  const ctx = routeCtx({ user, config }) as any;
  ctx.$config.api.url = API_URL;
  return ctx;
}

function runAs(user: FixtureUser | undefined, config: DeepPartial<AppConfig> = {}) {
  return converterTaskHandler(ctxFor(user, config), {
    id: JOB_ID,
    job_type: 'CONVERTER_TASK',
    payload: { work_version_id: WV, target: 'pdf' },
  } as any);
}

const spies: ReturnType<typeof vi.spyOn>[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  setDb(owner);
  state.facts = memoryDelegationFacts({
    workVersions: { [WV]: WORK },
    uploads: [{ cdn: CDN, cdnKey: CDN_KEY, workId: WORK }],
  });
  startConverterService.mockResolvedValue('msg-1');
  dbUpdateJob.mockImplementation(async (id: string, data: unknown) => ({
    id,
    ...(data as object),
  }));
  for (const level of ['log', 'info', 'warn', 'error'] as const) {
    spies.push(vi.spyOn(console, level).mockImplementation(() => undefined));
  }
});

afterEach(() => {
  spies.splice(0).forEach((spy) => spy.mockRestore());
});

describe('converterProfileJob', () => {
  test('converterProfileJob names the version, its work and its cdn_key prefix', () => {
    expect(
      converterProfileJob(
        { id: JOB_ID, invoked_by_id: owner.id },
        { id: WV, work_id: WORK, cdn: CDN, cdn_key: CDN_KEY },
      ),
    ).toEqual({
      id: JOB_ID,
      type: 'CONVERTER_TASK',
      invokedBy: owner.id,
      workId: WORK,
      workVersionId: WV,
      upload: { cdn: CDN, keyPrefix: CDN_KEY },
    });
  });

  test('no cdn_key → no upload detail', () => {
    const job = converterProfileJob(
      { id: JOB_ID, invoked_by_id: owner.id },
      { id: WV, work_id: WORK, cdn: CDN, cdn_key: null },
    );
    expect(job.upload).toBeUndefined();
    expect(
      converterProfileJob(
        { id: JOB_ID, invoked_by_id: owner.id },
        { id: WV, work_id: WORK, cdn: null, cdn_key: CDN_KEY },
      ).upload,
    ).toBeUndefined();
  });

  test('no invoker → invokedBy is empty (no person to delegate)', () => {
    expect(
      converterProfileJob(
        { id: JOB_ID, invoked_by_id: null },
        { id: WV, work_id: WORK, cdn: CDN, cdn_key: CDN_KEY },
      ).invokedBy,
    ).toBe('');
  });
});

describe('converterTaskHandler credential', () => {
  test('legacy: attributes carry a legacy handshake (today)', async () => {
    await runAs(owner);
    expect(startConverterService).toHaveBeenCalledOnce();
    const [attributes] = startConverterService.mock.calls[0];
    expect(attributes.jobUrl).toBe(`${API_URL}/jobs/${JOB_ID}`);
    expect(attributes.userId).toBe(owner.id);
    expect(peekTokenType(attributes.handshake)).toBe('legacy');
    const claims = verifyHandshakeToken(
      attributes.handshake,
      TEST_SECRETS.handshakeIssuer,
      TEST_SECRETS.handshakeSecret,
    ) as Record<string, unknown>;
    expect(claims).toMatchObject({ aud: 'CONVERTER_TASK', jobId: JOB_ID });
  });

  test("scoped: the Pub/Sub attributes carry a job token whose details are CONVERTER_TASK's profile", async () => {
    await runAs(owner, SCOPED);
    expect(startConverterService).toHaveBeenCalledOnce();
    const [attributes] = startConverterService.mock.calls[0];
    expect(attributes.jobUrl).toBe(`${API_URL}/jobs/${JOB_ID}`);
    expect(peekTokenType(attributes.handshake)).toBe('job');
    const verified = await verifyJobToken(attributes.handshake, await machine.keys(), {
      jobs: memoryJobLookup([
        { id: JOB_ID, job_type: 'CONVERTER_TASK', status: JobStatus.RUNNING, token_version: 1 },
      ]),
    });
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.claims.sub).toBe(owner.id);
    expect(verified.claims.act).toMatchObject({
      sub: `job:${JOB_ID}`,
      job_type: 'CONVERTER_TASK',
    });
    expect(verified.claims.authorization_details).toEqual([
      { type: 'job', id: JOB_ID, actions: ['update'] },
      { type: 'work_version', id: WV, actions: ['files:write', 'contains:write'] },
      { type: 'upload', cdn: CDN, key_prefix: `${CDN_KEY}/`, actions: ['stage', 'commit'] },
    ]);
    // The token is never logged, only its jti
    const logged = spies.flatMap((spy) => spy.mock.calls.map(serializeArgs)).join('\n');
    expect(logged).not.toContain(attributes.handshake);
    expect(logged).toContain(verified.claims.jti);
  });

  test('scoped: a version with no cdn_key gets no upload grant', async () => {
    setDb(owner, workVersionRow({ cdn_key: null }));
    await runAs(owner, SCOPED);
    const [attributes] = startConverterService.mock.calls[0];
    const payload = JSON.parse(
      Buffer.from(attributes.handshake.split('.')[1], 'base64url').toString(),
    );
    expect(payload.authorization_details.map((d: { type: string }) => d.type)).toEqual([
      'job',
      'work_version',
    ]);
  });

  test('scoped: a viewer-invoked job fails with the delegation message and publishes nothing', async () => {
    setDb(viewer);
    const thrown = await caught(() => runAs(viewer, SCOPED));
    expect(thrown).toBeInstanceOf(JobCredentialRefused);
    expect((thrown as JobCredentialRefused).reason).toBe('delegation');
    expect((thrown as Error).message).toContain('work:update');
    expect(startConverterService).not.toHaveBeenCalled();
    expect(dbUpdateJob).not.toHaveBeenCalled();
  });

  test('legacy: the same viewer-invoked job still publishes, with one [job-delegation] line', async () => {
    setDb(viewer);
    await runAs(viewer);
    expect(startConverterService).toHaveBeenCalledOnce();
    const lines = spies
      .flatMap((spy) => spy.mock.calls.map(serializeArgs))
      .filter((line) => line.startsWith('[job-delegation]'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('would refuse');
  });

  test('scoped: the profile job comes from the rows, not the payload (the invoker is the row’s)', async () => {
    // The context's user is the owner, but the job row names the viewer: the row decides
    setDb(viewer);
    const thrown = await caught(() => runAs(owner, SCOPED));
    expect(thrown).toBeInstanceOf(JobCredentialRefused);
    expect(startConverterService).not.toHaveBeenCalled();
  });

  test('scoped: a job with no invoker is refused and publishes nothing', async () => {
    setDb(null);
    const thrown = await caught(() => runAs(owner, SCOPED));
    expect(thrown).toBeInstanceOf(JobCredentialRefused);
    expect(startConverterService).not.toHaveBeenCalled();
  });
});

/**
 * The handler builds its token attributes with `dispatchTokenAttributes`. With no
 * `api.platformIdentity` they carry the bearer token; `exchange` publishes no bearer at all and
 * writes the job's grants to `Job.token_details` for the worker's exchange; `both` does both.
 */
describe('converterTaskHandler dispatch', () => {
  const exchangeConfig = (mode: string) => ({
    api: {
      ...SCOPED.api,
      platformIdentity: identityConfig({ dispatch: { CONVERTER_TASK: mode } }),
    },
  });

  beforeEach(() => {
    jobUpdate.mockResolvedValue({});
  });

  test('bearer mode publishes the handshake, jobUrl and userId attributes', async () => {
    await runAs(owner, SCOPED);
    const [attributes] = startConverterService.mock.calls[0];
    expect(Object.keys(attributes)).toEqual(['handshake', 'jobUrl', 'userId']);
    expect(peekTokenType(attributes.handshake)).toBe('job');
    expect(jobUpdate).not.toHaveBeenCalled();
  });

  test('exchange mode publishes no handshake attribute', async () => {
    await runAs(owner, exchangeConfig('exchange'));
    expect(startConverterService).toHaveBeenCalledOnce();
    const [attributes] = startConverterService.mock.calls[0];
    expect(attributes).toEqual({
      tokenExchange: 'v1',
      // The per-dispatch nonce the exchange asks for, stored only as a hash
      tokenExchangeNonce: expect.any(String),
      jobUrl: `${API_URL}/jobs/${JOB_ID}`,
      userId: owner.id,
    });
    expect(jobUpdate).toHaveBeenCalledOnce();
    const [{ data }] = jobUpdate.mock.calls[0];
    expect(data.token_details).toEqual({
      ver: 1,
      authorization_details: [
        { type: 'job', id: JOB_ID, actions: ['update'] },
        { type: 'work_version', id: WV, actions: ['files:write', 'contains:write'] },
        { type: 'upload', cdn: CDN, key_prefix: `${CDN_KEY}/`, actions: ['stage', 'commit'] },
      ],
      nonce_sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  });

  test('both mode publishes both', async () => {
    await runAs(owner, exchangeConfig('both'));
    const [attributes] = startConverterService.mock.calls[0];
    expect(attributes.tokenExchange).toBe('v1');
    expect(peekTokenType(attributes.handshake)).toBe('job');
    expect(jobUpdate).toHaveBeenCalledOnce();
  });

  test('exchange mode: a viewer-invoked job is refused and publishes nothing', async () => {
    setDb(viewer);
    const thrown = await caught(() => runAs(viewer, exchangeConfig('exchange')));
    expect(thrown).toBeInstanceOf(JobCredentialRefused);
    expect(startConverterService).not.toHaveBeenCalled();
    expect(jobUpdate).not.toHaveBeenCalled();
  });
});

describe('converterTaskHandler MyST package payload', () => {
  const docx = {
    name: 'paper.docx',
    path: `${CDN_KEY}/files/paper.docx`,
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };
  const manuscript = { name: 'manuscript.md', path: `${CDN_KEY}/sources/myst/manuscript.md` };
  const mystYml = { name: 'myst.yml', path: `${CDN_KEY}/sources/myst/myst.yml` };

  function runConversion(conversionType: string) {
    setDb(
      owner,
      workVersionRow({ metadata: { files: { docx, manuscript, mystYml } } }),
    );
    return converterTaskHandler(ctxFor(owner), {
      id: JOB_ID,
      job_type: 'CONVERTER_TASK',
      payload: { work_version_id: WV, target: 'pdf', conversion_type: conversionType },
    } as any);
  }

  test('myst-curvenote-pdf sends only the MyST package files, with no Word filename', async () => {
    await runConversion('myst-curvenote-pdf');
    const [, converterPayload] = startConverterService.mock.calls[0];
    expect(converterPayload.conversionType).toBe('myst-curvenote-pdf');
    expect(Object.keys(converterPayload.workVersion.metadata.files).sort()).toEqual([
      'manuscript',
      'mystYml',
    ]);
    expect(converterPayload.filename).toBeUndefined();
  });

  test('docx-lowriter-pdf still sends every file and names the PDF after the Word file', async () => {
    await runConversion('docx-lowriter-pdf');
    const [, converterPayload] = startConverterService.mock.calls[0];
    expect(Object.keys(converterPayload.workVersion.metadata.files)).toHaveLength(3);
    expect(converterPayload.filename).toBe('paper.pdf');
  });
});
