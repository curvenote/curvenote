/* eslint-disable import/no-extraneous-dependencies */
/**
 * POST /v1/uploads/stage: route wiring for the handshake route guard and for scoped job
 * tokens.
 *
 * The wrappers are mocked with a plain context object, so these tests only prove which options
 * each handler passes: the `action` opts in to job handshakes and job tokens (the converter and
 * check workers call it) through `withAPIWorkerContext`, the `loader` does not (no worker calls
 * it). A job token stages only when it holds `machine:uploads:stage` on some upload prefix (the
 * request names no destination), and in its own namespace `jobs/<jobId>`; a legacy handshake
 * stages under the service account's id. How a real signed token is accepted or refused is
 * proven in
 * packages/scms-server/tests/auth/withContextHandshake.test.ts and
 * withContextJobToken.test.ts.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { AuthorizationDetail } from '@curvenote/scms-core';
import { routeCtx, users } from '@curvenote/scms-server/testing';

const withAPISecureContext = vi.fn();
const withAPIWorkerContext = vi.fn();
const stageFilesForUpload = vi.fn();

// Reaper activity: counted after a successful request
const countJobActivity = vi.fn(async () => undefined);
vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    countJobActivity,
    withAPISecureContext,
    withAPIWorkerContext,
    stageFilesForUpload,
    StorageBackend: vi.fn(function StorageBackend() {
      return {};
    }),
  };
});
vi.mock('../../extensions/server', () => ({ extensions: [] }));

const { loader, action } = await import('./v1.uploads.stage');
const {
  MAX_UPLOAD_STAGE_FILES,
  MAX_UPLOAD_FILE_PATH_LENGTH,
  MAX_UPLOAD_CONTENT_TYPE_LENGTH,
  MAX_VALIDATION_ERROR_MESSAGE_LENGTH,
} = await import('@curvenote/scms-server');

function args(method: 'GET' | 'POST') {
  const init: RequestInit = { method, headers: { 'Content-Type': 'application/json' } };
  if (method === 'POST') init.body = JSON.stringify({ files: [] });
  return { params: {}, request: new Request('http://localhost/v1/uploads/stage', init) } as never;
}

/** A context as the real wrapper leaves it after verifying a legacy job handshake. */
function ctx() {
  return routeCtx({
    user: users.serviceAccount(),
    handshake: { jobId: 'job-1', jobType: 'CONVERTER_TASK' },
  });
}

const CDN = 'https://cdn.example.com';
const KEY = '0190c3a4-0000-7000-8000-000000000001';

/** A context as the real wrapper leaves it after verifying a job token with these details. */
function jobCtx(details?: AuthorizationDetail[]) {
  return routeCtx({ job: { jobId: 'job-1', jobType: 'CONVERTER_TASK', details } });
}

const UPLOAD_GRANT: AuthorizationDetail[] = [
  { type: 'job', id: 'job-1', actions: ['update'] },
  { type: 'upload', cdn: CDN, key_prefix: `${KEY}/`, actions: ['stage', 'commit'] },
];

describe('/v1/uploads/stage handshake route guard wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withAPISecureContext.mockResolvedValue(ctx());
    withAPIWorkerContext.mockResolvedValue(ctx());
    stageFilesForUpload.mockResolvedValue({ cached_items: [], upload_items: [] });
  });

  it('action passes { allowJobHandshake: true, allowJobToken: true } to withAPIWorkerContext', async () => {
    const a = args('POST') as any;
    const response = await action(a);
    expect(response.status).toBe(200);
    expect(withAPIWorkerContext).toHaveBeenCalledWith(
      a,
      expect.objectContaining({ allowJobHandshake: true, allowJobToken: true }),
    );
    expect(withAPISecureContext).not.toHaveBeenCalled();
  });

  it('loader does not opt in', async () => {
    const a = args('GET') as any;
    await loader(a);
    expect(withAPISecureContext).toHaveBeenCalledOnce();
    expect(withAPIWorkerContext).not.toHaveBeenCalled();
    const opts = withAPISecureContext.mock.calls[0][1];
    expect(opts?.allowJobHandshake).not.toBe(true);
    expect(opts?.allowJobToken).not.toBe(true);
  });

  it('a legacy handshake stages under the service account id', async () => {
    await action(args('POST') as any);
    expect(stageFilesForUpload).toHaveBeenCalledWith(
      expect.anything(),
      [],
      users.serviceAccount().id,
      undefined,
    );
  });
});

describe('/v1/uploads/stage with a scoped job token', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stageFilesForUpload.mockResolvedValue({ cached_items: [], upload_items: [] });
  });

  it('stages under jobs/<jobId>', async () => {
    withAPIWorkerContext.mockResolvedValue(jobCtx(UPLOAD_GRANT));
    const response = await action(args('POST') as any);
    expect(response.status).toBe(200);
    expect(stageFilesForUpload).toHaveBeenCalledWith(
      expect.anything(),
      [],
      'jobs/job-1',
      undefined,
    );
  });

  it('403 for a job-only token with no upload grant, before anything is staged', async () => {
    withAPIWorkerContext.mockResolvedValue(jobCtx());
    const thrown = await action(args('POST') as any).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(403);
    expect(stageFilesForUpload).not.toHaveBeenCalled();
  });

  it('403 for a token whose upload grant holds commit but not stage', async () => {
    withAPIWorkerContext.mockResolvedValue(
      jobCtx([{ type: 'upload', cdn: CDN, key_prefix: `${KEY}/`, actions: ['commit'] }]),
    );
    const thrown = await action(args('POST') as any).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(403);
    expect(stageFilesForUpload).not.toHaveBeenCalled();
  });
});

describe('/v1/uploads/stage takes only a hex md5', () => {
  const MD5 = '0123456789abcdef0123456789abcdef';

  function stage(md5: string) {
    return {
      params: {},
      request: new Request('http://localhost/v1/uploads/stage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: [{ path: 'index.html', content_type: 'text/html', md5, size: 1 }],
        }),
      }),
    } as never;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    withAPISecureContext.mockResolvedValue(ctx());
    withAPIWorkerContext.mockResolvedValue(ctx());
    stageFilesForUpload.mockResolvedValue({ cached_items: [], upload_items: [] });
  });

  it.each([`../alice/${MD5}`, `alice/${MD5}`, MD5.slice(1), `${MD5}x`, ''])(
    'md5 %j names a staged object outside the caller’s own prefix: 400, nothing staged',
    async (md5) => {
      const thrown = await action(stage(md5)).catch((e: unknown) => e);
      expect((thrown as Response).status).toBe(400);
      expect(stageFilesForUpload).not.toHaveBeenCalled();
    },
  );

  it.each([MD5, MD5.toUpperCase()])(
    'md5 %j (as the CLI and workers send) is staged',
    async (md5) => {
      const response = await action(stage(md5));
      expect(response.status).toBe(200);
      expect(stageFilesForUpload).toHaveBeenCalledOnce();
    },
  );
});

describe('/v1/uploads/stage takes a cdnKey for chunked stage requests', () => {
  function stage(cdnKey: unknown) {
    return {
      params: {},
      request: new Request('http://localhost/v1/uploads/stage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cdnKey, files: [] }),
      }),
    } as never;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    withAPIWorkerContext.mockResolvedValue(ctx());
    stageFilesForUpload.mockResolvedValue({ cached_items: [], upload_items: [] });
  });

  it('a caller-supplied cdnKey is passed through so the chunks share one deploy key', async () => {
    const response = await action(stage(KEY));
    expect(response.status).toBe(200);
    expect(stageFilesForUpload).toHaveBeenCalledWith(
      expect.anything(),
      [],
      users.serviceAccount().id,
      KEY,
    );
  });

  it.each(['not-a-uuid', `${KEY}/extra`, 42])('a non-uuid cdnKey %j is a 400', async (cdnKey) => {
    const thrown = await action(stage(cdnKey)).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(400);
    expect(stageFilesForUpload).not.toHaveBeenCalled();
  });
});

describe('/v1/uploads/stage caps the files array', () => {
  const MD5 = '0123456789abcdef0123456789abcdef';

  function stage(files: unknown[]) {
    return {
      params: {},
      request: new Request('http://localhost/v1/uploads/stage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files }),
      }),
    } as never;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    withAPIWorkerContext.mockResolvedValue(ctx());
    stageFilesForUpload.mockResolvedValue({ cached_items: [], upload_items: [] });
  });

  it('a files array over the cap is a 400 before anything is staged', async () => {
    const file = (path: string) => ({ path, content_type: 'text/html', md5: MD5, size: 1 });
    const files = Array.from({ length: MAX_UPLOAD_STAGE_FILES + 1 }, (_, i) => file(`f${i}`));
    const thrown = await action(stage(files)).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(400);
    expect(stageFilesForUpload).not.toHaveBeenCalled();
  });

  it('a capped array of invalid entries still gets a bounded validation error', async () => {
    const files = Array.from({ length: MAX_UPLOAD_STAGE_FILES }, () => 0);
    const thrown = (await action(stage(files)).catch((e: unknown) => e)) as Response;
    expect(thrown.status).toBe(400);
    const body = await thrown.json();
    expect(body.message).toContain('more validation issues omitted');
    expect(body.message.length).toBeLessThanOrEqual(MAX_VALIDATION_ERROR_MESSAGE_LENGTH);
    expect(stageFilesForUpload).not.toHaveBeenCalled();
  });

  it('oversized path and content_type strings are 400 before anything is staged', async () => {
    const valid = { path: 'index.html', content_type: 'text/html', md5: MD5, size: 1 };
    for (const file of [
      { ...valid, path: 'x'.repeat(MAX_UPLOAD_FILE_PATH_LENGTH + 1) },
      { ...valid, content_type: 'x'.repeat(MAX_UPLOAD_CONTENT_TYPE_LENGTH + 1) },
    ]) {
      const thrown = await action(stage([file])).catch((e: unknown) => e);
      expect((thrown as Response).status).toBe(400);
    }
    expect(stageFilesForUpload).not.toHaveBeenCalled();
  });
});

describe('/v1/uploads/stage reaper activity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stageFilesForUpload.mockResolvedValue({ cached_items: [], upload_items: [] });
  });

  it('reaper activity: a stage by a job token or a legacy handshake counts as its job activity', async () => {
    for (const context of [jobCtx(UPLOAD_GRANT), ctx()]) {
      countJobActivity.mockClear();
      withAPIWorkerContext.mockResolvedValue(context);
      expect((await action(args('POST'))).status).toBe(200);
      expect(countJobActivity).toHaveBeenCalledExactlyOnceWith(context);
    }
  });

  it('reaper activity: a refused stage counts nothing', async () => {
    withAPIWorkerContext.mockResolvedValue(
      jobCtx([{ type: 'job', id: 'job-1', actions: ['update'] }]),
    );
    await action(args('POST')).catch((e: unknown) => e);
    expect(countJobActivity).not.toHaveBeenCalled();
  });
});

/**
 * A signed-in caller stages files only with `app:uploads:create` (USER and SERVICE hold
 * it, a system admin passes through the bypass). A real user whose system role is ANON holds no
 * scope. A job handshake skips the check. A job token is not a user: the user-scope check is for
 * user callers only, and a job token is decided by its upload grant, in every helper mode.
 */
const { makeUser } = await import('@curvenote/scms-server/testing');
const { SystemRole } = await import('@curvenote/scms-db');
const { setAuthzEnforceForTests } = await import('@curvenote/scms-server');

describe('/v1/uploads/stage asks for app:uploads:create', () => {
  function signedIn(user: unknown) {
    return { user, authorized: { handshake: false, curvenote: true } };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    stageFilesForUpload.mockResolvedValue({ cached_items: [], upload_items: [] });
  });

  it.each([
    ['USER', () => users.user()],
    ['SERVICE', () => makeUser({ system_role: SystemRole.SERVICE })],
    ['system admin', () => users.systemAdmin()],
  ])('a %s stages files (200)', async (_label, make) => {
    withAPIWorkerContext.mockResolvedValue(signedIn(make()));
    const response = await action(args('POST'));
    expect(response.status).toBe(200);
    expect(stageFilesForUpload).toHaveBeenCalledOnce();
  });

  it('a user whose system role is ANON is refused (403); nothing is staged', async () => {
    withAPIWorkerContext.mockResolvedValue(signedIn(makeUser({ system_role: SystemRole.ANON })));
    const thrown = await action(args('POST')).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(403);
    expect(stageFilesForUpload).not.toHaveBeenCalled();
  });

  it('a job handshake skips the check', async () => {
    withAPIWorkerContext.mockResolvedValue({
      user: makeUser({ system_role: SystemRole.ANON }),
      authorized: { handshake: true, curvenote: false },
    });
    const response = await action(args('POST'));
    expect(response.status).toBe(200);
  });
});

describe('/v1/uploads/stage: a job token is decided by its grant, never by a user scope', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stageFilesForUpload.mockResolvedValue({ cached_items: [], upload_items: [] });
  });
  afterEach(() => setAuthzEnforceForTests(null));

  it.each(['bypass', 'scopes'] as const)(
    '%s mode: a job token with the stage grant stages under jobs/<jobId>, with no user and no app:uploads:create',
    async (mode) => {
      setAuthzEnforceForTests({ general: mode, site: mode, work: mode });
      const context = jobCtx(UPLOAD_GRANT);
      expect(context.user).toBeUndefined();
      withAPIWorkerContext.mockResolvedValue(context);
      const response = await action(args('POST'));
      expect(response.status).toBe(200);
      expect(stageFilesForUpload).toHaveBeenCalledWith(
        expect.anything(),
        [],
        'jobs/job-1',
        undefined,
      );
    },
  );

  it.each(['bypass', 'scopes'] as const)(
    '%s mode: a job token without the stage grant is 403 (not 401), and nothing is staged',
    async (mode) => {
      setAuthzEnforceForTests({ general: mode, site: mode, work: mode });
      withAPIWorkerContext.mockResolvedValue(
        jobCtx([{ type: 'job', id: 'job-1', actions: ['update'] }]),
      );
      const thrown = await action(args('POST')).catch((e: unknown) => e);
      expect((thrown as Response).status).toBe(403);
      expect(stageFilesForUpload).not.toHaveBeenCalled();
    },
  );
});

/** a declared size is a byte count the commit verifies — a negative one is a 400. */
describe('/v1/uploads/stage takes only a non-negative size', () => {
  const MD5 = '0123456789abcdef0123456789abcdef';

  function stage(size: number) {
    return {
      params: {},
      request: new Request('http://localhost/v1/uploads/stage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: [{ path: 'index.html', content_type: 'text/html', md5: MD5, size }],
        }),
      }),
    } as never;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    withAPISecureContext.mockResolvedValue(ctx());
    withAPIWorkerContext.mockResolvedValue(ctx());
    stageFilesForUpload.mockResolvedValue({ cached_items: [], upload_items: [] });
  });

  it.each([-1, -0.5, 1.5])('size %j is a 400, nothing staged', async (size) => {
    const thrown = await action(stage(size)).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(400);
    expect(stageFilesForUpload).not.toHaveBeenCalled();
  });

  it.each([0, 1])('size %j is staged', async (size) => {
    const response = await action(stage(size));
    expect(response.status).toBe(200);
    expect(stageFilesForUpload).toHaveBeenCalledOnce();
  });
});
