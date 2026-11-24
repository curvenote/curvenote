/* eslint-disable import/no-extraneous-dependencies */
/**
 * /app/works/new/site/:siteName (loader and action) asks for `work:create` (USER and SERVICE
 * hold it, a system admin passes through the bypass); `startFromScratch` keeps its own checks (the
 * create flow is available to the caller, and they may submit to the site). A real user whose
 * system role is ANON holds no scope.
 *
 * The wrapper and `startFromScratch` are mocked; `requireScopes` is the built one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';

const withAppContext = vi.fn();
const startFromScratch = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return { ...actual, withAppContext };
});
vi.mock('./startFromScratch.server', () => ({ startFromScratch }));

const { makeUser, users } = await import('@curvenote/scms-server/testing');
const { loader, action } = await import('./route');

function get() {
  return {
    params: { siteName: 'test-site' },
    request: new Request('http://localhost/app/works/new/site/test-site'),
  } as never;
}

function start() {
  const body = new FormData();
  body.set('intent', 'start');
  return {
    params: { siteName: 'test-site' },
    request: new Request('http://localhost/app/works/new/site/test-site', {
      method: 'POST',
      body,
    }),
  } as never;
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    const result = (await promise) as { init?: { status?: number }; status?: number } | null;
    if (result instanceof Response) return result.status;
    return result?.init?.status ?? 200;
  } catch (thrown) {
    if (thrown instanceof Response) return thrown.status;
    throw thrown;
  }
}

describe('/app/works/new/site/:siteName asks for work:create', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    startFromScratch.mockResolvedValue({ ok: true, path: '/app/works/w1/site/test-site/x' });
  });

  it.each([
    ['USER', () => users.user()],
    ['SERVICE', () => makeUser({ system_role: SystemRole.SERVICE })],
    ['system admin', () => users.systemAdmin()],
  ])('a %s gets the start page and starts a draft', async (_label, make) => {
    withAppContext.mockResolvedValue({ user: make() });
    expect(await statusOf(loader(get()))).toBe(200);
    expect(await statusOf(action(start()))).toBe(302);
    expect(startFromScratch).toHaveBeenCalledOnce();
  });

  it('works/new/site/:siteName loader and action return 403 without work:create (a user whose system role is ANON)', async () => {
    withAppContext.mockResolvedValue({ user: makeUser({ system_role: SystemRole.ANON }) });
    expect(await statusOf(loader(get()))).toBe(403);
    expect(await statusOf(action(start()))).toBe(403);
    expect(startFromScratch).not.toHaveBeenCalled();
  });

  it("startFromScratch's own refusal still answers for a caller holding work:create", async () => {
    withAppContext.mockResolvedValue({ user: users.user() });
    startFromScratch.mockResolvedValue({ ok: false, status: 403, message: 'not available' });
    expect(await statusOf(action(start()))).toBe(403);
  });
});
