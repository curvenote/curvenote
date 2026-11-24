/* eslint-disable import/no-extraneous-dependencies */
/**
 * The `create-new-draft` intent of `/app/works` asks for `app:works:create-draft`, not
 * `work:create`, which every USER holds (so `POST /v1/works` works for the CLI). A migration gives
 * `app:works:create-draft` to the other rows that hold `work:create` (SERVICE, custom roles), and
 * a system admin passes through the bypass.
 *
 * The wrapper and the draft writer are mocked; `userHasScope` is the built one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';

const withAppScopedContext = vi.fn();
const dbCreateDraftFileWork = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return { ...actual, withAppScopedContext, dbCreateDraftFileWork };
});
vi.mock('../../../extensions/client', () => ({ extensions: [] }));

const { makeUser, users } = await import('@curvenote/scms-server/testing');
const { action } = await import('./route');

function createNewDraft() {
  const body = new FormData();
  body.set('intent', 'create-new-draft');
  return {
    params: {},
    request: new Request('http://localhost/app/works', { method: 'POST', body }),
  } as never;
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    const result = await promise;
    const init = (result as { init?: { status?: number } })?.init;
    return init?.status ?? 200;
  } catch (thrown) {
    if (thrown instanceof Response) return thrown.status;
    throw thrown;
  }
}

describe('/app/works create-new-draft asks for app:works:create-draft', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbCreateDraftFileWork.mockResolvedValue({ id: 'work-new', versions: [{ id: 'wv-new' }] });
  });

  it('a SERVICE user creates a draft', async () => {
    withAppScopedContext.mockResolvedValue({ user: makeUser({ system_role: SystemRole.SERVICE }) });
    expect(await statusOf(action(createNewDraft()))).toBe(200);
    expect(dbCreateDraftFileWork).toHaveBeenCalledOnce();
  });

  it('a custom role holding app:works:create-draft creates a draft', async () => {
    withAppScopedContext.mockResolvedValue({
      user: users.customRole(['app:works:feature', 'app:works:create-draft']),
    });
    expect(await statusOf(action(createNewDraft()))).toBe(200);
  });

  it('a system admin creates a draft through the bypass', async () => {
    withAppScopedContext.mockResolvedValue({ user: users.systemAdmin() });
    expect(await statusOf(action(createNewDraft()))).toBe(200);
  });

  it('a USER, who holds work:create, is refused (403); no draft is made', async () => {
    withAppScopedContext.mockResolvedValue({
      user: makeUser({ system_scopes: ['app:works:feature', 'work:list', 'work:create'] }),
    });
    expect(await statusOf(action(createNewDraft()))).toBe(403);
    expect(dbCreateDraftFileWork).not.toHaveBeenCalled();
  });
});
