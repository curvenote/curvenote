/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsCore from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';

const { forms, server, steps, gate } = vi.hoisted(() => ({
  forms: { template: undefined as unknown as ScmsCore.FormTemplate },
  steps: [] as string[],
  gate: { actual: undefined as unknown as typeof ScmsServer.userCanSubmitToSite },
  server: {
    dbCreateDraftFileWork: vi.fn(),
    trackWorkCreated: vi.fn(),
    dbGetUserDraftsOnSite: vi.fn(),
    lock: vi.fn(),
    getUserScopesSet: vi.fn(),
    userCanSubmitToSite: vi.fn(),
    dbGetSite: vi.fn(),
    dbGetCategorizeData: vi.fn(),
    createDraft: vi.fn(),
  },
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsServer>();
  gate.actual = actual.userCanSubmitToSite;
  return {
    metadataForNewDraftFileWorkVersion: actual.metadataForNewDraftFileWorkVersion,
    dbCreateDraftFileWork: server.dbCreateDraftFileWork,
    trackWorkCreated: server.trackWorkCreated,
    getUserScopesSet: server.getUserScopesSet,
    // What the browser sees, built from the mocked scopes (no admin in these tests)
    scopeHolderFor: (user: unknown) => ({
      scopes: Array.from(server.getUserScopesSet(user) as Set<string>),
      admin_bypass: false,
    }),
    userCanSubmitToSite: server.userCanSubmitToSite,
    getPrismaClient: async () => ({
      $transaction: async (run: (tx: unknown) => unknown) => {
        const result = await run({ tx: true, $executeRaw: server.lock });
        steps.push('commit');
        return result;
      },
    }),
    SiteContextWithUser: class {
      site: unknown;
      constructor(_ctx: unknown, site: unknown) {
        this.site = site;
      }
    },
    sites: {
      dbGetSite: server.dbGetSite,
      submissions: {
        drafts: {
          dbGetCategorizeData: server.dbGetCategorizeData,
          dbGetUserDraftsOnSite: server.dbGetUserDraftsOnSite,
          create: server.createDraft,
        },
      },
    },
  };
});
vi.mock('../../../extensions/server', async () => {
  const core = await import('@curvenote/scms-core');
  const option = core.siteSubmissionWorkCreateOption({
    id: 'test-site-upload',
    label: 'Test site upload',
    description: 'Upload a manuscript and submit it to the site',
    siteName: 'test-site',
    scopes: ['ext:test-site-bridge:feature'],
  });
  return {
    extensions: [
      {
        id: 'test-site-bridge',
        name: 'Test site',
        description: 'Prepares uploads for the site',
        registerNavigation: () => [],
        getWorkCreateOptions: () => [option],
        getFormTemplates: () => ({
          templates: [forms.template],
          defaultTemplate: forms.template.id,
        }),
        getOperatedSites: () => ['test-site'],
        getSiteSubmitScope: () => 'ext:test-extension:feature',
      },
    ],
  };
});

import { startFromScratch } from './startFromScratch.server';

const filesStep = {
  type: 'files' as const,
  title: 'Files',
  certification: 'I confirm these are the files to send to the site.',
  slots: [{ slot: 'manuscript', label: 'Manuscript', optional: false, multiple: false }],
};
const preview = { type: 'preview' as const, title: 'Preview & submit' };
const filesFirstForm: ScmsCore.FormTemplate = {
  id: 'test-site-upload',
  version: 1,
  title: 'Test site upload',
  steps: [filesStep, { type: 'checks', title: 'Checks' }, preview],
};
const scope = {
  type: 'questions' as const,
  title: 'Scope',
  questions: [
    {
      id: 'research',
      title: 'How would you describe your research?',
      options: [
        { id: 'biological', label: 'Biological research' },
        { id: 'epidemiology', label: 'Epidemiological research' },
      ],
    },
  ],
};
const scopeFirstForm: ScmsCore.FormTemplate = {
  ...filesFirstForm,
  steps: [scope, filesStep, preview],
};
const withoutFiles: ScmsCore.FormTemplate = { ...filesFirstForm, steps: [preview] };

const ctx = {
  user: { id: 'u_maria' },
  $config: { app: { extensions: { 'test-site-bridge': { routes: true } } } },
} as never;
const site = { id: 'site_test_site', name: 'test-site', title: 'Test site' };
const articleKind = { id: 'kind_article', name: 'article' };
const openCollection = { id: 'col_main', name: 'main', open: true, kinds: [articleKind] };
const NOT_TAKING_UPLOADS = 'Test site is not taking submissions from an upload right now';

const tx = { tx: true, $executeRaw: server.lock };

function expectNothingCreated() {
  expect(server.dbCreateDraftFileWork).not.toHaveBeenCalled();
  expect(server.createDraft).not.toHaveBeenCalled();
  expect(server.trackWorkCreated).not.toHaveBeenCalled();
}

function recorded<T>(step: string, value: T) {
  return async () => {
    steps.push(step);
    return value;
  };
}

const untouchedStart = {
  submissionVersionId: 'sv_started',
  workId: 'w_started',
  metadata: { checks: { enabled: [] }, 'test-site': {} },
};
const startWithManuscript = {
  submissionVersionId: 'sv_uploaded',
  workId: 'w_uploaded',
  metadata: {
    checks: { enabled: [] },
    'test-site': {},
    files: { 'manuscript/fgfr.docx': { slot: 'manuscript', name: 'fgfr.docx' } },
  },
};

describe('startFromScratch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    steps.length = 0;
    forms.template = filesFirstForm;
    server.getUserScopesSet.mockReturnValue(
      new Set(['app:works:create-draft', 'app:works:upload', 'ext:test-site-bridge:feature']),
    );
    server.userCanSubmitToSite.mockReturnValue(true);
    server.dbGetSite.mockResolvedValue(site);
    server.dbGetCategorizeData.mockResolvedValue({
      collections: [openCollection],
      siteKinds: [articleKind],
    });
    server.lock.mockImplementation(recorded('lock', 1));
    server.dbGetUserDraftsOnSite.mockImplementation(recorded('find drafts', []));
    server.dbCreateDraftFileWork.mockImplementation(
      recorded('create work', { id: 'w_new', versions: [{ id: 'wv_new' }] }),
    );
    server.createDraft.mockImplementation(recorded('create draft', { id: 'sv_new' }));
    server.trackWorkCreated.mockImplementation(recorded('event', undefined));
  });

  it("creates a draft work for the site and its draft submission, and opens the draft's first step", async () => {
    const started = await startFromScratch(ctx, 'test-site');

    expect(started).toEqual({
      ok: true,
      path: '/app/works/w_new/site/test-site/submission/sv_new',
    });
    expect(server.dbCreateDraftFileWork).toHaveBeenCalledOnce();
    expect(server.dbCreateDraftFileWork.mock.calls[0][3]).toEqual({
      'test-site': {},
      checks: { enabled: [] },
    });
    expect(server.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({ site }),
      'wv_new',
      filesFirstForm,
      tx,
    );
  });

  it('opens on the first step when the form asks questions before Files', async () => {
    forms.template = scopeFirstForm;

    const started = await startFromScratch(ctx, 'test-site');

    expect(started).toEqual({
      ok: true,
      path: '/app/works/w_new/site/test-site/submission/sv_new',
    });
  });

  it('locks, looks for a start, creates the work and its draft in one transaction, and counts the work after commit', async () => {
    await startFromScratch(ctx, 'test-site');

    expect(steps).toEqual([
      'lock',
      'find drafts',
      'create work',
      'create draft',
      'commit',
      'event',
    ]);
    expect(server.dbGetUserDraftsOnSite).toHaveBeenCalledWith(tx, 'site_test_site', 'u_maria');
    expect(server.dbCreateDraftFileWork.mock.calls[0][4]).toEqual(tx);
    expect(server.createDraft.mock.calls[0][3]).toBe(server.dbCreateDraftFileWork.mock.calls[0][4]);
    expect(server.trackWorkCreated).toHaveBeenCalledWith(
      ctx,
      { id: 'w_new', versions: [{ id: 'wv_new' }] },
      'test-site-upload',
    );
  });

  it('rolls the work back and counts nothing when the site stops taking uploads before its draft is created', async () => {
    server.createDraft.mockImplementation(recorded('create draft', null));

    const started = await startFromScratch(ctx, 'test-site');

    expect(started).toEqual({ ok: false, status: 409, message: NOT_TAKING_UPLOADS });
    expect(steps).toEqual(['lock', 'find drafts', 'create work', 'create draft']);
    expect(server.trackWorkCreated).not.toHaveBeenCalled();
  });

  it('commits nothing and counts nothing when creating the draft fails', async () => {
    server.createDraft.mockRejectedValue(new Error('connection reset'));

    await expect(startFromScratch(ctx, 'test-site')).rejects.toThrow('connection reset');
    expect(steps).not.toContain('commit');
    expect(server.trackWorkCreated).not.toHaveBeenCalled();
  });

  it('opens the start that has no manuscript yet instead of creating a second work, as a reload does', async () => {
    server.dbGetUserDraftsOnSite.mockImplementation(recorded('find drafts', [untouchedStart]));

    const started = await startFromScratch(ctx, 'test-site');

    expect(started).toEqual({
      ok: true,
      path: '/app/works/w_started/site/test-site/submission/sv_started',
    });
    expectNothingCreated();
  });

  it('creates a second work when the earlier start already has its manuscript', async () => {
    server.dbGetUserDraftsOnSite.mockImplementation(recorded('find drafts', [startWithManuscript]));

    const started = await startFromScratch(ctx, 'test-site');

    expect(started).toEqual({
      ok: true,
      path: '/app/works/w_new/site/test-site/submission/sv_new',
    });
  });

  it('refuses a site that no create option starts from', async () => {
    const started = await startFromScratch(ctx, 'neuro-letters');

    expect(started).toEqual({
      ok: false,
      status: 404,
      message: "This site doesn't start new works from an upload",
    });
    expectNothingCreated();
  });

  it('refuses a user who cannot create works, and creates nothing', async () => {
    server.getUserScopesSet.mockReturnValue(
      new Set(['app:works:upload', 'ext:test-site-bridge:feature']),
    );

    const started = await startFromScratch(ctx, 'test-site');

    expect(started).toMatchObject({ ok: false, status: 403 });
    expectNothingCreated();
  });

  it('refuses a user holding work:create but not app:works:create-draft, and creates nothing', async () => {
    server.getUserScopesSet.mockReturnValue(
      new Set(['work:create', 'app:works:upload', 'ext:test-site-bridge:feature']),
    );

    const started = await startFromScratch(ctx, 'test-site');

    expect(started).toMatchObject({ ok: false, status: 403 });
    expectNothingCreated();
  });

  it("refuses a user without the extension's feature scope, and creates nothing", async () => {
    server.getUserScopesSet.mockReturnValue(
      new Set(['app:works:create-draft', 'app:works:upload']),
    );

    const started = await startFromScratch(ctx, 'test-site');

    expect(started).toMatchObject({ ok: false, status: 403 });
    expectNothingCreated();
  });

  it('refuses a user who cannot submit to the site, and creates nothing', async () => {
    server.userCanSubmitToSite.mockReturnValue(false);

    const started = await startFromScratch(ctx, 'test-site');

    expect(started).toMatchObject({ ok: false, status: 403 });
    expectNothingCreated();
  });

  describe('on an external site', () => {
    const externalSite = { ...site, private: false, restricted: false, external: true };
    const asUser = (user: Record<string, unknown>) =>
      ({
        user: { id: 'u_maria', ...user },
        $config: (ctx as { $config: unknown }).$config,
      }) as never;

    beforeEach(() => {
      server.userCanSubmitToSite.mockImplementation(gate.actual);
      server.dbGetSite.mockResolvedValue(externalSite);
    });

    it("refuses a user without the operating extension's submit scope, and creates nothing", async () => {
      const started = await startFromScratch(asUser({ roles: [] }), 'test-site');

      expect(started).toEqual({
        ok: false,
        status: 403,
        message: 'You do not have permission to submit to this site',
      });
      expectNothingCreated();
    });

    it('refuses a user who has only a site role on it', async () => {
      const siteRoles = [{ site: { name: 'test-site' }, role: 'SUBMITTER' }];
      const started = await startFromScratch(
        asUser({ roles: [], site_roles: siteRoles }),
        'test-site',
      );

      expect(started).toMatchObject({ ok: false, status: 403 });
      expectNothingCreated();
    });

    it("starts the draft for a user with the operating extension's submit scope", async () => {
      const roles = [{ role: { scopes: ['ext:test-extension:feature'] } }];
      const started = await startFromScratch(asUser({ roles }), 'test-site');

      expect(started).toMatchObject({ ok: true });
      expect(server.createDraft).toHaveBeenCalledOnce();
    });
  });

  it('says the site is not taking uploads when no collection is open, before creating a work', async () => {
    server.dbGetCategorizeData.mockResolvedValue({
      collections: [{ ...openCollection, open: false }],
      siteKinds: [articleKind],
    });

    const started = await startFromScratch(ctx, 'test-site');

    expect(started).toEqual({ ok: false, status: 409, message: NOT_TAKING_UPLOADS });
    expectNothingCreated();
  });

  it('says the site is not taking uploads when its open collection has no kinds, before creating a work', async () => {
    server.dbGetCategorizeData.mockResolvedValue({
      collections: [{ ...openCollection, kinds: [] }],
      siteKinds: [],
    });

    const started = await startFromScratch(ctx, 'test-site');

    expect(started).toEqual({ ok: false, status: 409, message: NOT_TAKING_UPLOADS });
    expectNothingCreated();
  });

  it('says the site is not taking uploads when its form has no Files step, before creating a work', async () => {
    forms.template = withoutFiles;

    const started = await startFromScratch(ctx, 'test-site');

    expect(started).toEqual({ ok: false, status: 409, message: NOT_TAKING_UPLOADS });
    expect(server.dbGetCategorizeData).not.toHaveBeenCalled();
    expectNothingCreated();
  });
});
