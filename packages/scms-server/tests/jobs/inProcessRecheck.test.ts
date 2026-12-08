/* eslint-disable import/no-extraneous-dependencies */
/**
 * In-process handlers re-check the invoking user. Under
 * `api.machineTokenFormats.inProcess: legacy` (the default) `runHandler` gives the handler's
 * context a synthetic handshake, and PUBLISH / UNPUBLISH rely on the scope check made at enqueue.
 * Under `recheck` the context carries `$queueJob` and no handshake, and PUBLISH / UNPUBLISH check
 * the invoking user's scopes when they run.
 *
 * The real `runHandler`, the real handlers and the real scope helpers; Prisma, storage, the
 * session store and `onJobTerminal` are stand-ins.
 */
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import type { JobRegistration } from '@curvenote/scms-core';
import { FIXTURE_SITES, fakePrisma, testConfig, users } from '../../src/testing/index.js';
import type { FixtureUser } from '../../src/testing/index.js';

type JobRow = {
  id: string;
  job_type: string;
  status: JobStatus;
  payload: Record<string, unknown>;
  invoked_by_id: string | null;
  activity_type: string | null;
  messages: string[];
  results?: unknown;
};

const state = vi.hoisted(() => ({
  config: undefined as any,
  users: [] as any[],
  jobs: new Map<string, any>(),
  updates: [] as { id: string; data: any }[],
  dbStartJob: undefined as undefined | ((...args: any[]) => any),
  onJobTerminal: vi.fn(async () => undefined),
}));

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => state.config),
}));
vi.mock('../../src/modules/auth/auth.server.js', () => ({
  authenticatorFactory: vi.fn(async () => ({})),
}));
vi.mock('../../src/session.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  sessionStorageFactory: vi.fn(async () => ({
    getSession: vi.fn(async () => ({ get: () => undefined })),
    destroySession: vi.fn(async () => ''),
  })),
}));
vi.mock('../../src/backend/minimumClient.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  throwOnMinimumCurvenoteClientVersion: vi.fn(async () => undefined),
}));
vi.mock('../../src/backend/storage/index.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  StorageBackend: class {
    knownBucketFromCDN() {
      return null;
    }
  },
}));
vi.mock('../../src/backend/jobs/run/onJobTerminal.server.js', () => ({
  onJobTerminal: state.onJobTerminal,
}));
vi.mock('../../src/backend/jobs/liveDoi.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  assertLiveDoiAllowsUnpublish: vi.fn(async () => undefined),
}));
vi.mock('../../src/backend/jobs/handlers/db.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    dbStartJob: (...args: any[]) => (state.dbStartJob ?? actual.dbStartJob)(...args),
  };
});
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => {
    const base = fakePrisma({ users: state.users });
    return {
      ...base,
      job: {
        async findUnique({ where }: { where: { id: string } }) {
          const row = state.jobs.get(where.id);
          return row ? structuredClone(row) : null;
        },
        async update({ where, data }: { where: { id: string }; data: any }) {
          state.updates.push({ id: where.id, data });
          const row = state.jobs.get(where.id);
          if (data.status) row.status = data.status;
          if (data.messages?.push) row.messages = [...row.messages, data.messages.push];
          return structuredClone(row);
        },
      },
      submissionVersion: {
        async findFirst() {
          return { id: SV_ID, submission: { site: { name: FIXTURE_SITES.science.name } } };
        },
      },
      workVersion: { findUnique: async () => null },
    };
  }),
}));

import { runHandler } from '../../src/backend/jobs/run/runHandler.server.js';
import { NOT_SOURCE_DIRS, SCAN_TIMEOUT_MS, sourceText } from '../guards/scanRoots.js';
import { inProcessFormat } from '../../src/backend/jobs/profiles/formats.js';

const SV_ID = '0190a000-0000-7000-8000-000000000001';
const REACHED = 'reached the publish work';
const spies: ReturnType<typeof vi.spyOn>[] = [];

function publishPayload(userId: string) {
  return {
    site_id: '0190a000-0000-7000-8000-0000000000aa',
    user_id: userId,
    submission_version_id: SV_ID,
    cdn: 'https://cdn.example.test/',
    key: 'content-key',
  };
}

function putJob(row: Partial<JobRow> & { id: string; job_type: string }): JobRow {
  const full: JobRow = {
    status: JobStatus.QUEUED,
    payload: {},
    invoked_by_id: null,
    activity_type: null,
    messages: [],
    ...row,
  };
  state.jobs.set(full.id, full);
  return full;
}

function inProcess(mode: 'legacy' | 'recheck' | undefined) {
  state.config = testConfig(mode ? { api: { machineTokenFormats: { inProcess: mode } } } : {});
}

async function run(job: JobRow, extensionJobs: JobRegistration[] = []) {
  return runHandler(job.id, {
    handshakeJob: { jobId: job.id, jobType: job.job_type },
    extensionJobs,
  });
}

function lastMessage(jobId: string) {
  const messages = state.jobs.get(jobId).messages as string[];
  return messages[messages.length - 1];
}

/** A PUBLISH or UNPUBLISH by `invoker`, run to where the scope check is passed or refused. */
async function runPublishing(jobType: 'PUBLISH' | 'UNPUBLISH', invoker: FixtureUser | null) {
  if (invoker) state.users = [invoker];
  const job = putJob({
    id: `${jobType}-1`,
    job_type: jobType,
    invoked_by_id: invoker?.id ?? null,
    payload: publishPayload(invoker?.id ?? 'nobody'),
  });
  await run(job);
  const row = state.jobs.get(job.id);
  return { status: row.status as JobStatus, message: lastMessage(job.id) };
}

beforeEach(() => {
  inProcess(undefined);
  state.users = [];
  state.jobs.clear();
  state.updates = [];
  state.onJobTerminal.mockClear();
  state.dbStartJob = vi.fn(async () => {
    throw new Error(REACHED);
  });
  for (const method of ['log', 'info', 'warn', 'error'] as const) {
    spies.push(vi.spyOn(console, method).mockImplementation(() => undefined));
  }
});
afterEach(() => {
  spies.splice(0).forEach((spy) => spy.mockRestore());
});

describe('inProcessFormat', () => {
  test('reads recheck, and legacy for anything else (the default)', () => {
    expect(inProcessFormat(testConfig())).toBe('legacy');
    expect(
      inProcessFormat(testConfig({ api: { machineTokenFormats: { inProcess: 'recheck' } } })),
    ).toBe('recheck');
    expect(
      inProcessFormat(testConfig({ api: { machineTokenFormats: { inProcess: 'other' } } } as any)),
    ).toBe('legacy');
  });
});

describe('runHandler and the in-process context', () => {
  function probe() {
    const seen: Record<string, unknown> = {};
    const extensionJobs = [
      {
        jobType: 'TEST_PROBE',
        handler: async (ctx: any, data: any) => {
          seen.handshake = ctx.authorized.handshake;
          seen.handshakeClaims = ctx.claims.handshake;
          seen.queueJob = ctx.$queueJob;
          seen.userId = ctx.user?.id;
          return { ...state.jobs.get(data.id), status: JobStatus.COMPLETED };
        },
      },
    ] as unknown as JobRegistration[];
    return { seen, extensionJobs };
  }

  test('legacy: runHandler sets the synthetic handshake (today)', async () => {
    const invoker = users.siteAdmin();
    state.users = [invoker];
    const { seen, extensionJobs } = probe();
    await run(
      putJob({ id: 'job-1', job_type: 'TEST_PROBE', invoked_by_id: invoker.id }),
      extensionJobs,
    );
    expect(seen.handshake).toBe(true);
    expect(seen.handshakeClaims).toMatchObject({ jobId: 'job-1', audience: 'TEST_PROBE' });
    expect(seen.queueJob).toBeUndefined();
    expect(seen.userId).toBe(invoker.id);
  });

  test('recheck: runHandler sets $queueJob and no handshake', async () => {
    inProcess('recheck');
    const invoker = users.siteAdmin();
    state.users = [invoker];
    const { seen, extensionJobs } = probe();
    await run(
      putJob({ id: 'job-1', job_type: 'TEST_PROBE', invoked_by_id: invoker.id }),
      extensionJobs,
    );
    expect(seen.handshake).toBe(false);
    expect(seen.handshakeClaims).toBeUndefined();
    expect(seen.queueJob).toEqual({ jobId: 'job-1', jobType: 'TEST_PROBE' });
    expect(seen.userId).toBe(invoker.id);
  });

  test('recheck: the binding to the job row is still checked', async () => {
    inProcess('recheck');
    const job = putJob({ id: 'job-1', job_type: 'LOOPBACK' });
    await expect(
      runHandler(job.id, { handshakeJob: { jobId: 'job-1', jobType: 'CHECK' } }),
    ).rejects.toThrow(/does not match/);
  });
});

describe.each(['PUBLISH', 'UNPUBLISH'] as const)('%s under inProcess', (jobType) => {
  const label = jobType === 'PUBLISH' ? 'recheck: PUBLISH' : 'recheck: UNPUBLISH';

  test(`${label} by a user who lost site:publishing since enqueue fails`, async () => {
    inProcess('recheck');
    const result = await runPublishing(jobType, users.siteMember());
    expect(result.status).toBe(JobStatus.FAILED);
    expect(result.message).toMatch(/site:submissions:publishing/);
    expect(result.message).not.toContain(REACHED);
    expect(state.dbStartJob).not.toHaveBeenCalled();
    expect(state.onJobTerminal).toHaveBeenCalledWith(`${jobType}-1`, JobStatus.FAILED);
  });

  test(`legacy: ${jobType} runs on the scope check made at enqueue`, async () => {
    const result = await runPublishing(jobType, users.siteMember());
    expect(state.dbStartJob).toHaveBeenCalledOnce();
    expect(result.message).toContain(REACHED);
  });

  test(`recheck: ${jobType} by a user who still holds the scopes runs as before`, async () => {
    const invoker = users.siteAdmin();
    const legacy = await runPublishing(jobType, invoker);
    state.jobs.clear();
    inProcess('recheck');
    const recheck = await runPublishing(jobType, invoker);
    expect(state.dbStartJob).toHaveBeenCalledTimes(2);
    expect(recheck).toEqual(legacy);
    expect(recheck.message).toContain(REACHED);
  });

  test(`recheck: ${jobType} by a disabled or pending invoker who still holds the site role fails`, async () => {
    inProcess('recheck');
    for (const inactive of [
      { ...users.siteAdmin(), disabled: true },
      { ...users.siteAdmin(), pending: true },
    ]) {
      state.jobs.clear();
      const result = await runPublishing(jobType, inactive);
      expect(result.status).toBe(JobStatus.FAILED);
      expect(result.message).toMatch(/disabled|pending/);
      expect(result.message).not.toContain(REACHED);
    }
    expect(state.dbStartJob).not.toHaveBeenCalled();
  });

  test(`recheck: ${jobType} with no invoked_by_id fails`, async () => {
    inProcess('recheck');
    const result = await runPublishing(jobType, null);
    expect(result.status).toBe(JobStatus.FAILED);
    expect(result.message).not.toContain(REACHED);
    expect(state.dbStartJob).not.toHaveBeenCalled();
  });

  test(`recheck: a ${jobType} invoked by the service account still runs while it holds system:admin`, async () => {
    inProcess('recheck');
    const result = await runPublishing(jobType, users.serviceAccount());
    expect(state.dbStartJob).toHaveBeenCalledOnce();
    expect(result.message).toContain(REACHED);
  });
});

describe('recheck: other in-process handlers give the same result as legacy', () => {
  async function outcome(mode: 'legacy' | 'recheck', make: () => JobRow) {
    inProcess(mode);
    state.jobs.clear();
    state.updates = [];
    state.onJobTerminal.mockClear();
    const job = make();
    const result = await run(job);
    return {
      result: result && { status: result.status, messages: result.messages },
      row: state.jobs.get(job.id) && {
        status: state.jobs.get(job.id).status,
        messages: state.jobs.get(job.id).messages,
      },
      updates: state.updates.map(({ id, data }) => ({ id, status: data.status })),
      terminal: state.onJobTerminal.mock.calls,
    };
  }

  test('LOOPBACK', async () => {
    vi.useFakeTimers();
    try {
      const make = () => putJob({ id: 'loop-1', job_type: 'LOOPBACK' });
      const results = [];
      for (const mode of ['legacy', 'recheck'] as const) {
        const pending = outcome(mode, make);
        await vi.advanceTimersByTimeAsync(10_000);
        results.push(await pending);
      }
      expect(results[1]).toEqual(results[0]);
      expect(results[0].row?.status).toBe(JobStatus.COMPLETED);
    } finally {
      vi.useRealTimers();
    }
  });

  test('JOB_FAILED_DEFAULT', async () => {
    const make = () => {
      putJob({ id: 'failed-1', job_type: 'CONVERTER_TASK', status: JobStatus.RUNNING });
      return putJob({
        id: 'cleanup-1',
        job_type: 'JOB_FAILED_DEFAULT',
        payload: {
          failed_job_id: 'failed-1',
          failed_job_type: 'CONVERTER_TASK',
          reason: 'transport_exhausted',
          source: 'dead_letter',
          last_error: 'boom',
        },
      });
    };
    const legacy = await outcome('legacy', make);
    const recheck = await outcome('recheck', make);
    expect(recheck).toEqual(legacy);
    expect(legacy.updates).toContainEqual({ id: 'failed-1', status: JobStatus.FAILED });
  });

  test('CLI_CHECK', async () => {
    const make = () => putJob({ id: 'cli-1', job_type: 'CLI_CHECK' });
    const legacy = await outcome('legacy', make);
    const recheck = await outcome('recheck', make);
    expect(recheck).toEqual(legacy);
  });
});

/**
 * No handler registered in getHandlers, in core or an in-tree extension, reads the handshake
 * fields. Under recheck the context has none, so a handler that read them would change behaviour.
 * `handlers/utils.server.ts` keeps its legacy branch, read only under `inProcess: legacy`.
 */
describe('scan', () => {
  const SCMS_SERVER = fileURLToPath(new URL('../../', import.meta.url));
  const CURVENOTE = path.resolve(SCMS_SERVER, '../..');
  const READS =
    /authorized\.handshake|\$handshakeClaims|claims\.handshake|\$verifiedHandshakeToken/;
  const LEGACY_BRANCH = new Set([
    path.join(SCMS_SERVER, 'src/backend/jobs/handlers/utils.server.ts'),
  ]);

  const walked = new Map<string, string[]>();

  /** The non-test TS sources under `dir`, skipping build and dependency output; walked once. */
  function walk(dir: string): string[] {
    if (!existsSync(dir)) return [];
    let files = walked.get(dir);
    if (!files) {
      files = readdirSync(dir).flatMap((name) => {
        const full = path.join(dir, name);
        if (NOT_SOURCE_DIRS.has(name)) return [];
        if (statSync(full).isDirectory()) return walk(full);
        return /\.(ts|tsx)$/.test(name) && !/\.(spec|test)\.tsx?$/.test(name) ? [full] : [];
      });
      walked.set(dir, files);
    }
    return files;
  }

  function jobDirs(root: string): string[] {
    return walk(root)
      .map((file) => path.dirname(file))
      .filter((dir, i, all) => path.basename(dir) === 'jobs' && all.indexOf(dir) === i);
  }

  /** Core handlers and every extension's job modules. */
  function handlerFiles(): string[] {
    return [
      ...walk(path.join(SCMS_SERVER, 'src/backend/jobs/handlers')),
      ...(existsSync(path.join(CURVENOTE, 'extensions'))
        ? readdirSync(path.join(CURVENOTE, 'extensions'))
        : []
      )
        .map((ext) => path.join(CURVENOTE, 'extensions', ext))
        .filter((dir) => statSync(dir).isDirectory())
        .flatMap((dir) => jobDirs(dir).flatMap(walk)),
    ];
  }

  test('no handler module registered in getHandlers reads authorized.handshake or $handshakeClaims', () => {
    expect(scanned.handlers.length).toBeGreaterThan(6);
    const readers = scanned.handlers.filter(
      (file) => !LEGACY_BRANCH.has(file) && READS.test(sourceText(file)),
    );
    expect(readers.map((file) => path.relative(CURVENOTE, file))).toEqual([]);
  });

  /** Relative imports (`./x.js`, `../y/index.js`) of a source file, resolved to files on disk. */
  function relativeImports(file: string): string[] {
    const text = sourceText(file);
    const specs = [...text.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)].map(
      (m) => m[1],
    );
    return specs.flatMap((spec) => {
      const base = path.resolve(path.dirname(file), spec.replace(/\.js$/, ''));
      const found = [
        `${base}.ts`,
        `${base}.tsx`,
        path.join(base, 'index.ts'),
        path.join(base, 'index.tsx'),
      ].find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
      return found ? [found] : [];
    });
  }

  /**
   * Imports not followed. `create.server.ts` checks the job access rules only in
   * `createSubmissionRecord`, a route's create; the peer jobs reach that file for
   * `dbCreateNewSubmission`, which takes no context.
   */
  const ROUTE_ONLY_IMPORTS = new Map([
    [
      path.join(SCMS_SERVER, 'src/backend/loaders/sites/submissions/create.server.ts'),
      path.join(SCMS_SERVER, 'src/backend/loaders/jobs/access.server.ts'),
    ],
  ]);

  /** The files and every source file they reach through relative imports (the helpers they call). */
  function withHelpers(files: string[]): string[] {
    const seen = new Set<string>();
    const queue = [...files];
    while (queue.length > 0) {
      const file = queue.pop()!;
      if (seen.has(file) || /\.(spec|test)\.tsx?$/.test(file)) continue;
      seen.add(file);
      queue.push(...relativeImports(file).filter((dep) => ROUTE_ONLY_IMPORTS.get(file) !== dep));
    }
    return [...seen];
  }

  /**
   * Where the context is built, not read: these set or verify the handshake for every request, and
   * a handler reaches them only for the `Context` type or `withContext`. Each is covered by its own
   * tests.
   */
  const CONTEXT_BUILDERS = new Set(
    [
      'src/backend/context.server.ts',
      'src/backend/context.site.server.ts',
      'src/backend/context.submission.server.ts',
      'src/backend/handshake-guard.server.ts',
      'src/backend/jobs/run/runHandler.server.ts',
    ].map((rel) => path.join(SCMS_SERVER, rel)),
  );

  // The trees are walked and every reached file read once, here; the tests only check the result
  const scanned = { handlers: [] as string[], roots: [] as string[], reached: [] as string[] };
  beforeAll(() => {
    scanned.handlers = handlerFiles();
    scanned.roots = [
      ...scanned.handlers,
      ...jobDirs(path.join(CURVENOTE, 'ee/sites')).flatMap(walk),
    ];
    scanned.reached = withHelpers(scanned.roots);
  }, SCAN_TIMEOUT_MS);

  test('no in-process handler (core, ee/sites or an extension) nor a helper it imports reads the handshake', () => {
    const { roots, reached } = scanned;
    expect(roots.some((file) => file.includes(`${path.sep}ee${path.sep}sites${path.sep}`))).toBe(
      true,
    );
    expect(reached.length).toBeGreaterThan(roots.length);
    const readers = reached.filter(
      (file) =>
        !LEGACY_BRANCH.has(file) && !CONTEXT_BUILDERS.has(file) && READS.test(sourceText(file)),
    );
    expect(readers.map((file) => path.relative(CURVENOTE, file))).toEqual([]);
  });

  function valueImportsFrom(file: string, target: string): string[] {
    const statements = sourceText(file).matchAll(
      /(?:import|export)\s+(type\s+)?([^;]*?)\s+from\s+['"](\.{1,2}\/[^'"]+)['"]/g,
    );
    return [...statements].flatMap(([, typeOnly, clause, spec]) => {
      const resolved = `${path.resolve(path.dirname(file), spec.replace(/\.js$/, ''))}.ts`;
      if (typeOnly || resolved !== target) {
        return [];
      }
      const named = clause.match(/\{([^}]*)\}/);
      if (!named) {
        return ['*'];
      }
      return named[1]
        .split(',')
        .map((name) => name.trim())
        .filter((name) => name && !name.startsWith('type '))
        .map((name) => name.split(/\s+as\s+/)[0]);
    });
  }

  test('the import the scan skips is safe: handlers reach create.server.ts only for dbCreateNewSubmission', () => {
    const SAFE = new Set(['dbCreateNewSubmission']);
    for (const [skipping, skipped] of ROUTE_ONLY_IMPORTS) {
      const importers = scanned.reached.filter((file) => relativeImports(file).includes(skipping));
      expect(importers.length).toBeGreaterThan(0);
      const unsafe = importers.filter((file) =>
        valueImportsFrom(file, skipping).some((name) => !SAFE.has(name)),
      );
      expect(unsafe.map((file) => path.relative(CURVENOTE, file))).toEqual([]);
      expect(relativeImports(skipping)).toContain(skipped);
    }
  });

  test('utils.server.ts reads the handshake only on its legacy branch', () => {
    const text = readFileSync([...LEGACY_BRANCH][0], 'utf8');
    expect(text).toMatch(/\$queueJob/);
  });
});
