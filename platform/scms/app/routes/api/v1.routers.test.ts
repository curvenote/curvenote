/* eslint-disable import/no-extraneous-dependencies */
/**
 * POST /v1/routers attaches the request's `cdn_key` to a new router only when the caller could
 * commit to it: a fresh key (`curvenote deploy` commits, then creates the
 * router), or the key of a router the caller created; never a work's key or another user's.
 *
 * `assertCanAttachCdnKey` is mocked: these tests prove the route asks it before creating the
 * router and creates nothing when it refuses. The rule is proven with real signed credentials in
 * packages/scms-server/tests/uploads/commitAccess.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const withAPISecureContext = vi.fn();
const assertCanAttachCdnKey = vi.fn();
const routerCreate = vi.fn();
const routerFindFirst = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    withAPISecureContext,
    assertCanAttachCdnKey,
    getPrismaClient: vi.fn(async () => ({
      dnsRouter: { create: routerCreate, findFirst: routerFindFirst },
    })),
  };
});

const { action } = await import('./v1.routers');

const CDN = 'https://cdn.example.com';
const KEY = '0190c3a4-0000-7000-8000-00000000000a';

function post(body: Record<string, unknown>) {
  return {
    params: {},
    request: new Request('http://localhost/v1/routers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  } as never;
}

const { makeUser, users } = await import('@curvenote/scms-server/testing');
const { SystemRole } = await import('@curvenote/scms-db');

// A USER, as getUserById loads one (it holds app:routers:create)
const ctx = {
  user: { ...makeUser({ id: 'bob' }), username: 'bob' },
  authorized: { curvenote: true },
};

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    return ((await promise) as Response).status;
  } catch (thrown) {
    if (thrown instanceof Response) return thrown.status;
    throw thrown;
  }
}

describe('POST /v1/routers attaches a cdn_key only for someone who could commit to it', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withAPISecureContext.mockResolvedValue(ctx);
    routerCreate.mockImplementation(async ({ data }: any) => data);
  });

  it("a work's or another user's key is refused: no router is created", async () => {
    assertCanAttachCdnKey.mockRejectedValue(new Response(null, { status: 403 }));
    const status = await statusOf(
      action(post({ cdn: CDN, cdn_key: KEY, domain: 'bob.curve.space' })),
    );
    expect(status).toBe(403);
    expect(assertCanAttachCdnKey).toHaveBeenCalledWith(ctx, CDN, KEY);
    expect(routerCreate).not.toHaveBeenCalled();
  });

  it('deploy still works: a router for the freshly committed key is created', async () => {
    assertCanAttachCdnKey.mockResolvedValue(undefined);
    const status = await statusOf(
      action(post({ cdn: CDN, cdn_key: KEY, domain: 'bob.curve.space' })),
    );
    expect(status).toBe(201);
    expect(routerCreate).toHaveBeenCalledOnce();
  });

  it('a key is lower-cased before it is checked and attached', async () => {
    assertCanAttachCdnKey.mockResolvedValue(undefined);
    const status = await statusOf(
      action(post({ cdn: CDN, cdn_key: KEY.toUpperCase(), domain: 'bob.curve.space' })),
    );
    expect(status).toBe(201);
    expect(assertCanAttachCdnKey).toHaveBeenCalledWith(ctx, CDN, KEY);
    expect(routerCreate.mock.calls[0][0].data.cdn_key).toBe(KEY);
  });

  it('a curve.space domain of another user is still refused (400) before the key is checked', async () => {
    const status = await statusOf(
      action(post({ cdn: CDN, cdn_key: KEY, domain: 'eve.curve.space' })),
    );
    expect(status).toBe(400);
    expect(routerCreate).not.toHaveBeenCalled();
  });
});

/**
 * A signed-in caller creates a router only with `app:routers:create` (USER and SERVICE
 * hold it, a system admin passes through the bypass), checked first. A real user whose system role
 * is ANON holds no scope. A job handshake skips the check.
 */
describe('POST /v1/routers asks for app:routers:create', () => {
  const body = { cdn: CDN, cdn_key: KEY, domain: 'bob.curve.space' };

  beforeEach(() => {
    vi.clearAllMocks();
    assertCanAttachCdnKey.mockResolvedValue(undefined);
    routerCreate.mockImplementation(async ({ data }: any) => data);
  });

  it.each([
    ['USER', () => makeUser({ id: 'bob' })],
    ['SERVICE', () => makeUser({ id: 'bob', system_role: SystemRole.SERVICE })],
    ['system admin', () => ({ ...users.systemAdmin(), id: 'bob' })],
  ])('a %s creates a router (201)', async (_label, make) => {
    withAPISecureContext.mockResolvedValue({
      user: { ...make(), username: 'bob' },
      authorized: { curvenote: true, handshake: false },
    });
    expect(await statusOf(action(post(body)))).toBe(201);
    expect(routerCreate).toHaveBeenCalledOnce();
  });

  it('a user whose system role is ANON is refused (403); no router is created', async () => {
    withAPISecureContext.mockResolvedValue({
      user: { ...makeUser({ id: 'bob', system_role: SystemRole.ANON }), username: 'bob' },
      authorized: { curvenote: true, handshake: false },
    });
    expect(await statusOf(action(post(body)))).toBe(403);
    expect(assertCanAttachCdnKey).not.toHaveBeenCalled();
    expect(routerCreate).not.toHaveBeenCalled();
  });

  it('a job handshake skips the check', async () => {
    withAPISecureContext.mockResolvedValue({
      user: { ...makeUser({ id: 'bob', system_role: SystemRole.ANON }), username: 'bob' },
      authorized: { curvenote: false, handshake: true },
    });
    expect(await statusOf(action(post(body)))).toBe(201);
  });
});
