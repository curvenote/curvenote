/* eslint-disable import/no-extraneous-dependencies */
/**
 * POST /v1/uploads/commit: route wiring for the handshake route guard and the commit's
 * key binding.
 *
 * The wrapper is mocked with a plain context object, so these tests only prove which option each
 * handler passes to `withAPISecureContext`: the `action` opts in to job handshakes (the converter
 * and check workers call it), the `loader` does not (no worker calls it). How a real signed
 * token is accepted or refused is proven in
 * packages/scms-server/tests/auth/withContextHandshake.test.ts.
 *
 * `assertCanCommitToCdnKey` is mocked too: these tests prove the route asks it before touching
 * storage and copies nothing when it refuses. Who may write which key is proven with real signed
 * credentials in packages/scms-server/tests/uploads/commitAccess.test.ts, which also
 * proves `commitDestination` (used here unmocked, from the built package).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { AuthorizationDetail } from '@curvenote/scms-core';
import { routeCtx, users } from '@curvenote/scms-server/testing';

const withAPISecureContext = vi.fn();
const withAPIWorkerContext = vi.fn();
const assertCanCommitToCdnKey = vi.fn();
const fileExists = vi.fn();
const fileCopy = vi.fn();

// Reaper activity: counted after a successful request
const countJobActivity = vi.fn(async () => undefined);
vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    countJobActivity,
    withAPISecureContext,
    withAPIWorkerContext,
    assertCanCommitToCdnKey,
    StorageBackend: vi.fn(function StorageBackend() {
      return { concurrency: 2, knownBucketFromCDN: vi.fn(() => 'cdn') };
    }),
    File: vi.fn(function File(_backend: unknown, id: string) {
      return { id, exists: fileExists, copy: fileCopy };
    }),
  };
});
vi.mock('../../extensions/server', () => ({ extensions: [] }));

const { loader, action } = await import('./v1.uploads.commit');

const KEY = '0190c3a4-0000-7000-8000-000000000001';
const MD5 = 'd41d8cd98f00b204e9800998ecf8427e';

const CDN = 'https://cdn.example.com';

function args(method: 'GET' | 'POST', files: unknown[] = [], cdnKey = KEY) {
  const init: RequestInit = { method, headers: { 'Content-Type': 'application/json' } };
  if (method === 'POST') {
    init.body = JSON.stringify({ cdn: CDN, cdnKey, files });
  }
  return { params: {}, request: new Request('http://localhost/v1/uploads/commit', init) } as never;
}

/** A context as the real wrapper leaves it after verifying a legacy job handshake. */
function ctx() {
  return routeCtx({
    user: users.serviceAccount(),
    handshake: { jobId: 'job-1', jobType: 'CONVERTER_TASK' },
  });
}

/** A context as the real wrapper leaves it after verifying a job token with these details. */
function jobCtx(details?: AuthorizationDetail[]) {
  return routeCtx({ job: { jobId: 'job-1', jobType: 'CONVERTER_TASK', details } });
}

const grantOn = (keyPrefix: string, actions = ['stage', 'commit']): AuthorizationDetail[] => [
  { type: 'job', id: 'job-1', actions: ['update'] },
  { type: 'upload', cdn: CDN, key_prefix: keyPrefix, actions },
];

describe('/v1/uploads/commit handshake route guard wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withAPISecureContext.mockResolvedValue(ctx());
    withAPIWorkerContext.mockResolvedValue(ctx());
    assertCanCommitToCdnKey.mockResolvedValue(undefined);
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
});

describe('/v1/uploads/commit with a scoped job token', () => {
  const file = (path: string, md5 = MD5) => ({ path, content_type: 'text/html', md5, size: 1 });

  beforeEach(() => {
    vi.clearAllMocks();
    assertCanCommitToCdnKey.mockResolvedValue(undefined);
    fileExists.mockResolvedValue(true);
    fileCopy.mockResolvedValue(undefined);
  });

  it('reads jobs/<jobId>/<md5> and copies into the key', async () => {
    withAPIWorkerContext.mockResolvedValue(jobCtx(grantOn(`${KEY}/`)));
    const response = await action(args('POST', [file('index.html')]));
    expect(response.status).toBe(200);
    const { File } = (await import('@curvenote/scms-server')) as any;
    expect(File).toHaveBeenCalledWith(expect.anything(), `jobs/job-1/${MD5}`, 'hashstore');
    expect(assertCanCommitToCdnKey).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      CDN,
      KEY,
    );
    expect(fileCopy).toHaveBeenCalledWith(`${KEY}/index.html`, 'cdn');
  });

  it('403 for a path outside the key prefix (w1/v10 vs w1/v1), before any storage call', async () => {
    withAPIWorkerContext.mockResolvedValue(jobCtx(grantOn(`${KEY}/v1/`)));
    const thrown = await action(args('POST', [file('v1/ok.html'), file('v10/x.html')])).catch(
      (e: unknown) => e,
    );
    expect((thrown as Response).status).toBe(403);
    expect(assertCanCommitToCdnKey).not.toHaveBeenCalled();
    expect(fileExists).not.toHaveBeenCalled();
    expect(fileCopy).not.toHaveBeenCalled();
  });

  it("403 for another version's upload prefix (another key), before any storage call", async () => {
    withAPIWorkerContext.mockResolvedValue(jobCtx(grantOn(`${KEY}/`)));
    const thrown = await action(
      args('POST', [file('index.html')], '0190c3a4-0000-7000-8000-000000000002'),
    ).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(403);
    expect(fileExists).not.toHaveBeenCalled();
    expect(fileCopy).not.toHaveBeenCalled();
  });

  it('403 for a token with a stage grant but no commit grant', async () => {
    withAPIWorkerContext.mockResolvedValue(jobCtx(grantOn(`${KEY}/`, ['stage'])));
    const thrown = await action(args('POST', [file('index.html')])).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(403);
    expect(fileCopy).not.toHaveBeenCalled();
  });

  it('403 for a job-only token', async () => {
    withAPIWorkerContext.mockResolvedValue(jobCtx());
    const thrown = await action(args('POST', [file('index.html')])).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(403);
    expect(fileCopy).not.toHaveBeenCalled();
  });

  it('a legacy handshake still reads <service account id>/<md5>', async () => {
    withAPIWorkerContext.mockResolvedValue(ctx());
    const response = await action(args('POST', [file('index.html')]));
    expect(response.status).toBe(200);
    const { File } = (await import('@curvenote/scms-server')) as any;
    expect(File).toHaveBeenCalledWith(
      expect.anything(),
      `${users.serviceAccount().id}/${MD5}`,
      'hashstore',
    );
  });
});

describe('/v1/uploads/commit key binding wiring', () => {
  const file = (path: string, md5 = MD5) => ({ path, content_type: 'text/html', md5, size: 1 });

  beforeEach(() => {
    vi.clearAllMocks();
    withAPISecureContext.mockResolvedValue(ctx());
    withAPIWorkerContext.mockResolvedValue(ctx());
    assertCanCommitToCdnKey.mockResolvedValue(undefined);
    fileExists.mockResolvedValue(true);
    fileCopy.mockResolvedValue(undefined);
  });

  it('asks assertCanCommitToCdnKey with the body’s cdn and cdnKey, then copies into the key', async () => {
    const response = await action(args('POST', [file('index.html')]));
    expect(response.status).toBe(200);
    expect(assertCanCommitToCdnKey).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      CDN,
      KEY,
    );
    expect(fileCopy).toHaveBeenCalledWith(`${KEY}/index.html`, 'cdn');
  });

  it('a refused key copies nothing and does not look at staged files', async () => {
    assertCanCommitToCdnKey.mockRejectedValue(new Response(null, { status: 403 }));
    const thrown = await action(args('POST', [file('index.html')])).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(403);
    expect(fileExists).not.toHaveBeenCalled();
    expect(fileCopy).not.toHaveBeenCalled();
  });

  it('a path that leaves the key is a 400 before anything is copied', async () => {
    const thrown = await action(
      args('POST', [file('index.html'), file('../0190c3a4-0000-7000-8000-000000000002/x')]),
    ).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(400);
    expect(fileExists).not.toHaveBeenCalled();
    expect(fileCopy).not.toHaveBeenCalled();
  });

  it('an md5 that is not a hex digest (it names the staged object) is a 400', async () => {
    const thrown = await action(
      args('POST', [file('index.html', '../other-user/d41d8cd98f00b204e9800998ecf8427e')]),
    ).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(400);
    expect(fileExists).not.toHaveBeenCalled();
    expect(fileCopy).not.toHaveBeenCalled();
  });
});

describe('/v1/uploads/commit reaper activity', () => {
  const file = (path: string, md5 = MD5) => ({ path, content_type: 'text/html', md5, size: 1 });

  beforeEach(() => {
    vi.clearAllMocks();
    assertCanCommitToCdnKey.mockResolvedValue(undefined);
    fileExists.mockResolvedValue(true);
    fileCopy.mockResolvedValue(undefined);
  });

  it('reaper activity: a commit by a job token or a legacy handshake counts as its job activity', async () => {
    for (const context of [jobCtx(grantOn(`${KEY}/`)), ctx()]) {
      countJobActivity.mockClear();
      withAPIWorkerContext.mockResolvedValue(context);
      expect((await action(args('POST', [file('index.html')]))).status).toBe(200);
      expect(countJobActivity).toHaveBeenCalledExactlyOnceWith(context);
    }
  });

  it('reaper activity: a refused commit counts nothing', async () => {
    withAPIWorkerContext.mockResolvedValue(jobCtx());
    await action(args('POST', [file('index.html')])).catch((e: unknown) => e);
    expect(countJobActivity).not.toHaveBeenCalled();
  });
});

/**
 * A signed-in caller commits only with `app:uploads:create` (USER and SERVICE hold it, a
 * system admin passes through the bypass), checked before the key is. A real user whose system
 * role is ANON holds no scope. A job handshake skips the check. A job token is not
 * a user: the user-scope check is for user callers only, and a job token is decided by its commit
 * grant on every destination, in every helper mode.
 */
const { makeUser } = await import('@curvenote/scms-server/testing');
const { SystemRole } = await import('@curvenote/scms-db');
const { setAuthzEnforceForTests } = await import('@curvenote/scms-server');

describe('/v1/uploads/commit asks for app:uploads:create', () => {
  function signedIn(user: unknown) {
    return { user, authorized: { handshake: false, curvenote: true } };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    assertCanCommitToCdnKey.mockResolvedValue(undefined);
  });

  it.each([
    ['USER', () => users.user()],
    ['SERVICE', () => makeUser({ system_role: SystemRole.SERVICE })],
    ['system admin', () => users.systemAdmin()],
  ])('a %s commits (200)', async (_label, make) => {
    withAPIWorkerContext.mockResolvedValue(signedIn(make()));
    const response = await action(args('POST'));
    expect(response.status).toBe(200);
    expect(assertCanCommitToCdnKey).toHaveBeenCalledOnce();
  });

  it('a user whose system role is ANON is refused (403) before the key is checked', async () => {
    withAPIWorkerContext.mockResolvedValue(signedIn(makeUser({ system_role: SystemRole.ANON })));
    const thrown = await action(args('POST')).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(403);
    expect(assertCanCommitToCdnKey).not.toHaveBeenCalled();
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

describe('/v1/uploads/commit: a job token is decided by its grant, never by a user scope', () => {
  const file = (path: string) => ({ path, content_type: 'text/html', md5: MD5, size: 1 });

  beforeEach(() => {
    vi.clearAllMocks();
    assertCanCommitToCdnKey.mockResolvedValue(undefined);
    fileExists.mockResolvedValue(true);
    fileCopy.mockResolvedValue(undefined);
  });
  afterEach(() => setAuthzEnforceForTests(null));

  it.each(['bypass', 'scopes'] as const)(
    '%s mode: a job token with the commit grant commits, with no user and no app:uploads:create',
    async (mode) => {
      setAuthzEnforceForTests({ general: mode, site: mode, work: mode });
      const context = jobCtx(grantOn(`${KEY}/`));
      expect(context.user).toBeUndefined();
      withAPIWorkerContext.mockResolvedValue(context);
      const response = await action(args('POST', [file('index.html')]));
      expect(response.status).toBe(200);
      expect(fileCopy).toHaveBeenCalledOnce();
    },
  );

  it.each(['bypass', 'scopes'] as const)(
    '%s mode: a job token without the commit grant is 403 (not 401), before the key is checked',
    async (mode) => {
      setAuthzEnforceForTests({ general: mode, site: mode, work: mode });
      withAPIWorkerContext.mockResolvedValue(jobCtx(grantOn(`${KEY}/`, ['stage'])));
      const thrown = await action(args('POST', [file('index.html')])).catch((e: unknown) => e);
      expect((thrown as Response).status).toBe(403);
      expect(assertCanCommitToCdnKey).not.toHaveBeenCalled();
      expect(fileCopy).not.toHaveBeenCalled();
    },
  );
});
