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
const listDraftsInProgress = vi.fn();
const deleteDraftInProgress = vi.fn();
const deleteAllDraftsInProgress = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return { ...actual, withAppContext };
});
vi.mock('./startFromScratch.server', () => ({ startFromScratch, listDraftsInProgress }));
vi.mock('./deleteDrafts.server', () => ({ deleteDraftInProgress, deleteAllDraftsInProgress }));

const { makeUser, users } = await import('@curvenote/scms-server/testing');
const { loader, action, shouldRevalidate } = await import('./route');

function get() {
  return {
    params: { siteName: 'test-site' },
    request: new Request('http://localhost/app/works/new/site/test-site'),
  } as never;
}

function start(intent = 'start', fields: Record<string, string> = {}) {
  const body = new FormData();
  body.set('intent', intent);
  for (const [name, value] of Object.entries(fields)) {
    body.set(name, value);
  }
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
    listDraftsInProgress.mockResolvedValue([]);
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

const fgfrRow = {
  submissionVersionId: 'sv_fgfr',
  workId: 'w_fgfr',
  workVersionId: 'wv_fgfr',
  path: '/app/works/w_fgfr/site/test-site/submission/sv_fgfr',
  workTitle: 'FGFR signaling in zebrafish fin regeneration',
  dateCreated: '2026-11-20T09:00:00.000Z',
  dateModified: '2026-11-23T16:00:00.000Z',
  stepTitle: 'Checks',
  fileCount: 4,
};
const coralRow = { ...fgfrRow, submissionVersionId: 'sv_coral', workId: 'w_coral', workTitle: '' };

describe('/app/works/new/site/:siteName with drafts in progress', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withAppContext.mockResolvedValue({ user: users.user() });
    startFromScratch.mockResolvedValue({ ok: true, path: '/app/works/w1/site/test-site/x' });
    listDraftsInProgress.mockResolvedValue([fgfrRow, coralRow]);
    deleteDraftInProgress.mockResolvedValue({ ok: true });
    deleteAllDraftsInProgress.mockResolvedValue({ deleted: 2, failed: 0 });
  });

  it('tells the page she has drafts in progress, without sending them', async () => {
    expect(await loader(get())).toEqual({ hasDraftsInProgress: true });
  });

  it('gives the resume dialog her drafts in progress', async () => {
    const result = await action(start('get-drafts'));
    expect(result).toEqual({ drafts: [fgfrRow, coralRow] });
    expect(listDraftsInProgress).toHaveBeenCalledWith(expect.anything(), 'test-site');
  });

  it('starts a new submission on purpose', async () => {
    const result = await statusOf(action(start('start-new')));
    expect(result).toBe(302);
    expect(startFromScratch).toHaveBeenCalledWith(expect.anything(), 'test-site', 'start-new');
  });

  it('deletes one of her drafts', async () => {
    const result = await action(start('delete-draft', { workId: 'w_fgfr' }));
    expect(result).toEqual({ success: true });
    expect(deleteDraftInProgress).toHaveBeenCalledWith(expect.anything(), 'test-site', 'w_fgfr');
  });

  it('answers 404 with the general error shape for a draft that is not hers', async () => {
    deleteDraftInProgress.mockResolvedValue({
      ok: false,
      status: 404,
      message: 'Draft submission not found',
    });

    const result = await action(start('delete-draft', { workId: 'w_other' }));
    expect(result).toMatchObject({
      init: { status: 404 },
      data: { error: { type: 'general', message: 'Draft submission not found' } },
    });
  });

  it('asks for the work to delete', async () => {
    const result = await action(start('delete-draft'));
    expect(result).toMatchObject({
      init: { status: 400 },
      data: { error: { type: 'general' } },
    });
    expect(deleteDraftInProgress).not.toHaveBeenCalled();
  });

  it('deletes all her drafts and says how many went', async () => {
    const result = await action(start('delete-all-drafts'));
    expect(result).toEqual({
      success: true,
      deleted: 2,
      failed: 0,
    });
    expect(deleteAllDraftsInProgress).toHaveBeenCalledWith(expect.anything(), 'test-site');
  });

  it.each([
    ['start-new', {}, startFromScratch, 'Invalid `prisma.$executeRaw()` invocation'],
    [
      'delete-draft',
      { workId: 'w_fgfr' },
      deleteDraftInProgress,
      'No draft versions found to delete',
    ],
  ])(
    'answers a %s that breaks with a plain 500 in the general shape, and logs the cause',
    async (intent, fields, step, cause) => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const broken = new Error(cause);
      step.mockRejectedValue(broken);

      const result = await action(start(intent, fields));

      expect(result).toMatchObject({
        init: { status: 500 },
        data: {
          error: { type: 'general', message: 'Something went wrong. Try again in a moment.' },
        },
      });
      expect(JSON.stringify(result)).not.toContain(cause);
      expect(logged).toHaveBeenCalledWith(expect.any(String), broken);
      logged.mockRestore();
    },
  );

  it('refuses an intent it does not know, with the general error shape', async () => {
    const response = await action(start('restart'));

    expect(response).toMatchObject({
      init: { status: 400 },
      data: { error: { type: 'general' } },
    });
    expect(startFromScratch).not.toHaveBeenCalled();
  });
});

describe('/app/works/new/site/:siteName reloads its drafts', () => {
  function after(intent: string) {
    const formData = new FormData();
    formData.set('intent', intent);
    return shouldRevalidate({ formData, defaultShouldRevalidate: true } as never);
  }

  it.each(['get-drafts', 'delete-draft', 'delete-all-drafts'])(
    'not after the resume dialog posts %s, so deleting the last draft keeps the dialog open',
    (intent) => {
      expect(after(intent)).toBe(false);
    },
  );

  it.each(['start', 'start-new'])(
    'after a %s, so a draft made meanwhile opens the dialog',
    (intent) => {
      expect(after(intent)).toBe(true);
    },
  );
});
