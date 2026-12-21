// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma } = vi.hoisted(() => ({
  prisma: {
    work: { findUnique: vi.fn(async () => null) },
    workUser: { findMany: vi.fn(async () => []) },
    workVersion: { findUnique: vi.fn(async () => null) },
    site: { findUnique: vi.fn(async () => null) },
    submission: { findUnique: vi.fn(async () => null) },
  },
}));

vi.mock('./prisma.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, getPrismaClient: async () => prisma };
});
vi.mock('../app-config.server.js', () => ({
  getConfig: vi.fn(async () => {
    throw new Error('no config');
  }),
}));

const { withContext } = await import('./context.server.js');

import { paramContainsNulByte } from './db-params.server.js';
import { dbGetWork, dbGetWorkForUser, dbGetUserWorkRoles } from './loaders/works/get.server.js';
import { dbGetWorkVersion } from './loaders/works/versions/get.server.js';
import { dbGetSite } from './loaders/sites/get.server.js';
import { dbGetSubmission } from './loaders/sites/submissions/get.server.js';

const NUL_ID = '0190c3a4-0001-7000-8000-000000000000\0';

describe('paramContainsNulByte', () => {
  it('is true only for a value holding a NUL byte', () => {
    expect(paramContainsNulByte(NUL_ID)).toBe(true);
    expect(paramContainsNulByte('\0')).toBe(true);
    expect(paramContainsNulByte('work-1')).toBe(false);
  });
});

describe('dbGet* helpers treat a NUL-byte param as a miss', () => {
  // Postgres rejects \0 in a text value (error 22021); before the guard the query threw a
  // PrismaClientKnownRequestError and the route answered 500 with the error details.
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dbGetWork returns null without querying', async () => {
    expect(await dbGetWork(NUL_ID)).toBeNull();
    expect(prisma.work.findUnique).not.toHaveBeenCalled();
  });

  it('dbGetWorkForUser returns null without querying', async () => {
    expect(await dbGetWorkForUser({ id: 'u1' } as never, NUL_ID)).toBeNull();
    expect(prisma.work.findUnique).not.toHaveBeenCalled();
  });

  it('dbGetUserWorkRoles returns [] without querying', async () => {
    expect(await dbGetUserWorkRoles('u1', NUL_ID)).toEqual([]);
    expect(prisma.workUser.findMany).not.toHaveBeenCalled();
  });

  it('dbGetWorkVersion returns null without querying, on either id', async () => {
    expect(await dbGetWorkVersion(NUL_ID, 'v1')).toBeNull();
    expect(await dbGetWorkVersion('w1', 'v1\0')).toBeNull();
    expect(prisma.workVersion.findUnique).not.toHaveBeenCalled();
  });

  it('dbGetSite returns null without querying', async () => {
    expect(await dbGetSite('site\0')).toBeNull();
    expect(prisma.site.findUnique).not.toHaveBeenCalled();
  });

  it('dbGetSubmission returns null without querying', async () => {
    expect(await dbGetSubmission({ id: 's1\0' })).toBeNull();
    expect(prisma.submission.findUnique).not.toHaveBeenCalled();
  });

  it('ordinary params still query', async () => {
    await dbGetWork('work-1');
    await dbGetSite('test-site');
    await dbGetSubmission({ id: 's1' });
    expect(prisma.work.findUnique).toHaveBeenCalledOnce();
    expect(prisma.site.findUnique).toHaveBeenCalledOnce();
    expect(prisma.submission.findUnique).toHaveBeenCalledOnce();
  });
});

describe('withContext rejects a control-char path param', () => {
  // The shared guard sits ahead of config load and auth, so a param holding a control char
  // answers 404 for every route a `with*Context` wraps — including routes that call
  // `getPrismaClient()` directly and bypass the guarded `dbGet*` helpers.
  const args = (params: Record<string, string>) =>
    ({
      request: new Request('http://localhost/v1/works/abc'),
      params,
      context: {},
    }) as never;

  it('answers 404 before touching config or auth', async () => {
    const thrown = await withContext(args({ workId: 'abc\0def' })).catch((e) => e);
    expect(thrown).toBeInstanceOf(Response);
    expect(thrown.status).toBe(404);
  });

  it.each(['\0', 'a\tb', 'x\ny', 'end\x07f', 'del\x7fete'])(
    'answers 404 for the control char in %j',
    async (bad) => {
      const thrown = await withContext(args({ workId: bad })).catch((e) => e);
      expect(thrown).toBeInstanceOf(Response);
      expect(thrown.status).toBe(404);
    },
  );

  it('lets ordinary params through to auth', async () => {
    const thrown = await withContext(args({ workId: 'work-1' })).catch((e) => e);
    expect(thrown).not.toBeInstanceOf(Response);
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toBe('no config');
  });
});
