/* eslint-disable import/no-extraneous-dependencies */
/**
 * GET /v1/my/works lists the caller's works only with `work:list` on the platform (USER
 * and SERVICE hold it, a system admin passes through the bypass). A real user whose system role is
 * ANON holds no scope. A job handshake skips the check.
 *
 * The wrapper and the list are mocked; `requireScopes` is the built one.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';

const withAPISecureContext = vi.fn();
const list = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return { ...actual, withAPISecureContext, my: { ...actual.my, works: { list } } };
});

const { makeUser, users } = await import('@curvenote/scms-server/testing');
const { loader } = await import('./v1.my.works');

function get() {
  return { params: {}, request: new Request('http://localhost/v1/my/works') } as never;
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    return ((await promise) as Response).status;
  } catch (thrown) {
    if (thrown instanceof Response) return thrown.status;
    throw thrown;
  }
}

function as(user: unknown, handshake = false) {
  withAPISecureContext.mockResolvedValue({
    user,
    authorized: { curvenote: !handshake, handshake },
  });
}

describe('GET /v1/my/works asks for work:list', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    list.mockResolvedValue({ items: [], links: {} });
  });

  it.each([
    ['USER', () => users.user()],
    ['SERVICE', () => makeUser({ system_role: SystemRole.SERVICE })],
    ['system admin', () => users.systemAdmin()],
  ])('a %s gets the list (200)', async (_label, make) => {
    as(make());
    expect(await statusOf(loader(get()))).toBe(200);
    expect(list).toHaveBeenCalledOnce();
  });

  it('a user whose system role is ANON is refused (403); nothing is listed', async () => {
    as(makeUser({ system_role: SystemRole.ANON }));
    expect(await statusOf(loader(get()))).toBe(403);
    expect(list).not.toHaveBeenCalled();
  });

  it('a job handshake skips the check', async () => {
    as(makeUser({ system_role: SystemRole.ANON }), true);
    expect(await statusOf(loader(get()))).toBe(200);
  });
});
