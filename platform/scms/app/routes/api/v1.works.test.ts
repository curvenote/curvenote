/* eslint-disable import/no-extraneous-dependencies */
/**
 * POST /v1/works attaches the request's `cdn_key` to the new work's version only when the caller
 * could commit to it.
 *
 * `assertCanAttachCdnKey` is mocked: these tests prove the route asks it before anything is read
 * or written, and reads and writes nothing when it refuses. The rule itself (a UUID, a known CDN
 * bucket, a fresh key or `work:update` on every work using it, a router's creator) is proven with
 * real signed credentials in packages/scms-server/tests/uploads/commitAccess.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const withAPISecureContext = vi.fn();
const assertCanAttachCdnKey = vi.fn();
const worksCreate = vi.fn();
const formatWorkDTO = vi.fn();
const transaction = vi.fn();
const workCount = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    withAPISecureContext,
    assertCanAttachCdnKey,
    getPrismaClient: vi.fn(async () => ({
      work: { count: workCount },
      $transaction: transaction,
    })),
    works: { ...actual.works, create: worksCreate, formatWorkDTO },
  };
});

const { action } = await import('./v1.works');

const PRV = 'https://prv.example.com/';
const VICTIM_KEY = '0190c3a4-0000-7000-8000-00000000000a';
const FRESH_KEY = '0190c3a4-0000-7000-8000-00000000000f';

function post(body: Record<string, unknown>) {
  return {
    params: {},
    request: new Request('http://localhost/v1/works', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  } as never;
}

const { makeUser, users } = await import('@curvenote/scms-server/testing');
const { SystemRole } = await import('@curvenote/scms-db');

// A USER, as getUserById loads one (it holds work:create)
const ctx = { user: makeUser({ id: 'bob' }), authorized: { curvenote: true, handshake: false } };

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    const response = (await promise) as Response;
    return response.status;
  } catch (thrown) {
    if (thrown instanceof Response) return thrown.status;
    throw thrown;
  }
}

describe('POST /v1/works attaches a cdn_key only for someone who could commit to it', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withAPISecureContext.mockResolvedValue(ctx);
    workCount.mockResolvedValue(0);
    worksCreate.mockResolvedValue({ id: 'work-new' });
    formatWorkDTO.mockReturnValue({ id: 'work-new' });
    transaction.mockResolvedValue({ work: { id: 'work-new' }, version: { id: 'wv-new' } });
  });

  it.each([
    ['MyST (no contains)', {}],
    ['MyST (contains myst)', { contains: ['myst'] }],
    ['files', { contains: ['files'] }],
  ])(
    "another user's key is refused on the %s path: no config read, nothing written, no DTO",
    async (_label, extra) => {
      assertCanAttachCdnKey.mockRejectedValue(new Response(null, { status: 403 }));
      const status = await statusOf(action(post({ cdn: PRV, cdn_key: VICTIM_KEY, ...extra })));
      expect(status).toBe(403);
      expect(assertCanAttachCdnKey).toHaveBeenCalledWith(ctx, PRV, VICTIM_KEY);
      expect(worksCreate).not.toHaveBeenCalled();
      expect(transaction).not.toHaveBeenCalled();
      expect(formatWorkDTO).not.toHaveBeenCalled();
    },
  );

  it('cdn_key "sub" is refused (400) before anything is read or written', async () => {
    assertCanAttachCdnKey.mockRejectedValue(new Response(null, { status: 400 }));
    const status = await statusOf(action(post({ cdn: PRV, cdn_key: 'sub', title: 'x' })));
    expect(status).toBe(400);
    expect(assertCanAttachCdnKey).toHaveBeenCalledWith(ctx, PRV, 'sub');
    expect(worksCreate).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it('CLI still works: a new MyST work with its freshly staged key is created', async () => {
    assertCanAttachCdnKey.mockResolvedValue(undefined);
    const status = await statusOf(
      action(post({ cdn: PRV, cdn_key: FRESH_KEY, key: 'my-paper-1' })),
    );
    expect(status).toBe(201);
    expect(assertCanAttachCdnKey).toHaveBeenCalledWith(ctx, PRV, FRESH_KEY);
    expect(worksCreate).toHaveBeenCalledWith(ctx, PRV, FRESH_KEY, 'my-paper-1');
  });

  it('`work register` still works: a work from metadata with its cdn and key is created', async () => {
    assertCanAttachCdnKey.mockResolvedValue(undefined);
    const status = await statusOf(
      action(post({ cdn: PRV, cdn_key: FRESH_KEY, title: 'Registered', contains: ['files'] })),
    );
    expect(status).toBe(201);
    expect(transaction).toHaveBeenCalledOnce();
  });

  it('a key is lower-cased before it is checked and attached', async () => {
    assertCanAttachCdnKey.mockRejectedValue(new Response(null, { status: 403 }));
    expect(await statusOf(action(post({ cdn: PRV, cdn_key: VICTIM_KEY.toUpperCase() })))).toBe(403);
    expect(assertCanAttachCdnKey).toHaveBeenCalledWith(ctx, PRV, VICTIM_KEY);
    assertCanAttachCdnKey.mockResolvedValue(undefined);
    expect(await statusOf(action(post({ cdn: PRV, cdn_key: FRESH_KEY.toUpperCase() })))).toBe(201);
    expect(assertCanAttachCdnKey).toHaveBeenLastCalledWith(ctx, PRV, FRESH_KEY);
    expect(worksCreate).toHaveBeenCalledWith(ctx, PRV, FRESH_KEY, undefined);
  });

  it('a work from a title alone attaches no key and asks nothing', async () => {
    const status = await statusOf(action(post({ title: 'An e2e work' })));
    expect(status).toBe(201);
    expect(assertCanAttachCdnKey).not.toHaveBeenCalled();
    expect(transaction).toHaveBeenCalledOnce();
  });
});

/**
 * A signed-in caller creates a work only with `work:create` (USER and SERVICE hold it, a system
 * admin passes through the bypass), checked before the body is read. A real user whose system role
 * is ANON holds no scope. A job handshake skips the check.
 */
describe('POST /v1/works asks for work:create', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    workCount.mockResolvedValue(0);
    transaction.mockResolvedValue({ work: { id: 'work-new' }, version: { id: 'wv-new' } });
    formatWorkDTO.mockReturnValue({ id: 'work-new' });
  });

  function as(user: unknown, handshake = false) {
    withAPISecureContext.mockResolvedValue({
      user,
      authorized: { curvenote: !handshake, handshake },
    });
  }

  it.each([
    ['USER', () => makeUser({ id: 'bob' })],
    ['SERVICE', () => makeUser({ id: 'bob', system_role: SystemRole.SERVICE })],
    ['system admin', () => ({ ...users.systemAdmin(), id: 'bob' })],
  ])('a %s creates a work (201)', async (_label, make) => {
    as(make());
    expect(await statusOf(action(post({ title: 'A work' })))).toBe(201);
    expect(transaction).toHaveBeenCalledOnce();
  });

  it('a user whose system role is ANON is refused (403); nothing is written', async () => {
    as(makeUser({ id: 'bob', system_role: SystemRole.ANON }));
    expect(await statusOf(action(post({ title: 'A work' })))).toBe(403);
    expect(transaction).not.toHaveBeenCalled();
    expect(workCount).not.toHaveBeenCalled();
  });

  it('an ANON-role user with an empty body gets 403, not the 400 a USER gets', async () => {
    as(makeUser({ id: 'bob', system_role: SystemRole.ANON }));
    expect(await statusOf(action(post({})))).toBe(403);
    as(makeUser({ id: 'bob' }));
    expect(await statusOf(action(post({})))).toBe(400);
  });

  it('a job handshake skips the check', async () => {
    as(makeUser({ id: 'bob', system_role: SystemRole.ANON }), true);
    expect(await statusOf(action(post({ title: 'A work' })))).toBe(201);
  });
});

describe('POST /v1/works bounds the free-form fields', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withAPISecureContext.mockResolvedValue(ctx);
    workCount.mockResolvedValue(0);
    formatWorkDTO.mockReturnValue({ id: 'work-new' });
    transaction.mockResolvedValue({ work: { id: 'work-new' }, version: { id: 'wv-new' } });
  });

  it('a body over maxBytes.createWork is refused 413 before validation', async () => {
    const status = await statusOf(
      action(
        post({
          title: 'x',
          authors: ['a'.repeat(4 * 1024 * 1024)],
        }),
      ),
    );
    expect(status).toBe(413);
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each<[string, Record<string, unknown>]>([
    ['authors over the item cap', { authors: Array(4097).fill('a') }],
    ['an author string over the char cap', { authors: ['a'.repeat(256)] }],
    ['author_details over the item cap', { author_details: Array(4097).fill({}) }],
    ['author_details over the serialized cap', { author_details: [{ blob: 'x'.repeat(262_145) }] }],
    // Under the cap in UTF-16 code units, over it in UTF-8 bytes: the cap counts bytes.
    [
      'author_details over the serialized cap in UTF-8 bytes',
      { author_details: [{ blob: 'é'.repeat(200_000) }] },
    ],
    ['contains over the item cap', { contains: Array(1025).fill('x') }],
    [
      'metadata over the serialized cap',
      {
        metadata: Object.fromEntries(
          Array.from({ length: 2000 }, (_, i) => [`k${i}`, 'x'.repeat(140)]),
        ),
      },
    ],
  ])('%s gets a 400, nothing is written', async (_label, extra) => {
    const status = await statusOf(action(post({ title: 'A work', ...extra })));
    expect(status).toBe(400);
    expect(transaction).not.toHaveBeenCalled();
    expect(formatWorkDTO).not.toHaveBeenCalled();
  });

  it('the caps still admit a large real work (201)', async () => {
    const status = await statusOf(
      action(
        post({
          title: 'A collaboration work',
          authors: Array(2048).fill('An Author'),
          contains: ['myst'],
          metadata: { source: 'submission' },
          tags: ['a-tag'],
        }),
      ),
    );
    expect(status).toBe(201);
    expect(transaction).toHaveBeenCalledOnce();
  });
});
