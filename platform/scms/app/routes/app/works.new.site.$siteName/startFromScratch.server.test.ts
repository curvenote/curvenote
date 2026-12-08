/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsCore from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';

const { forms, server, steps, gate, draftForm } = vi.hoisted(() => ({
  draftForm: vi.fn(),
  forms: { template: undefined as unknown as ScmsCore.FormTemplate },
  steps: [] as string[],
  gate: { actual: undefined as unknown as typeof ScmsServer.userCanSubmitToSite },
  server: {
    dbCreateDraftFileWork: vi.fn(),
    trackWorkCreated: vi.fn(),
    dbGetUserDraftsOnSite: vi.fn(),
    userCanChangeDraft: vi.fn(),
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
          userCanChangeDraft: server.userCanChangeDraft,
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

vi.mock(
  '../works.$workId.site.$siteName.submission.$submissionVersionId/newWorkDraft.server',
  () => ({ draftForm }),
);

import { listDraftsInProgress, startFromScratch } from './startFromScratch.server';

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

const START_PAGE = { ok: true, path: '/app/works/new/site/test-site' };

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

const formStamp = { form: { template: 'test-site-upload', version: 1 } };

function openDraft(change: Record<string, unknown>) {
  return {
    submissionVersionId: 'sv_started',
    workId: 'w_started',
    workVersionId: 'wv_started',
    workVersionDraft: true,
    workTitle: null,
    dateCreated: '2026-11-20T09:00:00.000Z',
    dateModified: '2026-11-20T09:00:00.000Z',
    metadata: { checks: { enabled: [] }, 'test-site': {} },
    draftMetadata: formStamp,
    stamp: formStamp.form,
    ...change,
  };
}

const untouchedStart = openDraft({});
const scopeAnswered = openDraft({
  submissionVersionId: 'sv_scoped',
  workId: 'w_scoped',
  dateModified: '2026-11-24T08:00:00.000Z',
  draftMetadata: { form: { ...formStamp.form, questions: { research: 'biological' } } },
});
const fgfrDraft = openDraft({
  submissionVersionId: 'sv_fgfr',
  workId: 'w_fgfr',
  workVersionId: 'wv_fgfr',
  workTitle: 'FGFR signaling in zebrafish fin regeneration',
  dateModified: '2026-11-23T16:00:00.000Z',
  metadata: {
    checks: { enabled: [] },
    files: {
      'manuscript/fgfr.docx': { slot: 'manuscript', name: 'fgfr.docx' },
      'figures/fig1.png': { slot: 'figures', name: 'fig1.png' },
    },
  },
  draftMetadata: { form: { ...formStamp.form, resumeStep: { index: 2, version: 1 } } },
});
const startWithFigures = openDraft({
  submissionVersionId: 'sv_figures',
  workId: 'w_figures',
  workVersionId: 'wv_figures',
  metadata: {
    checks: { enabled: [] },
    'test-site': {},
    files: { 'figures/fig1.png': { slot: 'figures', name: 'fig1.png' } },
  },
});
const coralDraft = openDraft({
  submissionVersionId: 'sv_coral',
  workId: 'w_coral',
  workVersionId: 'wv_coral',
  workVersionDraft: false,
  workTitle: 'Coral heat stress and symbiont loss',
  dateModified: '2026-11-10T12:00:00.000Z',
  metadata: {},
});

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
    server.userCanChangeDraft.mockResolvedValue(true);
    draftForm.mockImplementation(() => forms.template);
    server.dbCreateDraftFileWork.mockImplementation(
      recorded('create work', { id: 'w_new', versions: [{ id: 'wv_new' }] }),
    );
    server.createDraft.mockImplementation(recorded('create draft', { id: 'sv_new' }));
    server.trackWorkCreated.mockImplementation(recorded('event', undefined));
  });

  it("creates a draft work for the site and its draft submission, and opens the draft's first step", async () => {
    const started = await startFromScratch(ctx, 'test-site', 'start');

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

    const started = await startFromScratch(ctx, 'test-site', 'start');

    expect(started).toEqual({
      ok: true,
      path: '/app/works/w_new/site/test-site/submission/sv_new',
    });
  });

  it('locks, looks for a start, creates the work and its draft in one transaction, and counts the work after commit', async () => {
    await startFromScratch(ctx, 'test-site', 'start');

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

    const started = await startFromScratch(ctx, 'test-site', 'start');

    expect(started).toEqual({ ok: false, status: 409, message: NOT_TAKING_UPLOADS });
    expect(steps).toEqual(['lock', 'find drafts', 'create work', 'create draft']);
    expect(server.trackWorkCreated).not.toHaveBeenCalled();
  });

  it('commits nothing and counts nothing when creating the draft fails', async () => {
    server.createDraft.mockRejectedValue(new Error('connection reset'));

    await expect(startFromScratch(ctx, 'test-site', 'start')).rejects.toThrow('connection reset');
    expect(steps).not.toContain('commit');
    expect(server.trackWorkCreated).not.toHaveBeenCalled();
  });

  it('opens the start that has no files yet instead of creating a second work, as a reload does', async () => {
    server.dbGetUserDraftsOnSite.mockImplementation(recorded('find drafts', [untouchedStart]));

    const started = await startFromScratch(ctx, 'test-site', 'start');

    expect(started).toEqual({
      ok: true,
      path: '/app/works/w_started/site/test-site/submission/sv_started',
    });
    expectNothingCreated();
  });

  it('sends the author back to the start page, where the resume dialog asks, and creates nothing, when a draft is in progress', async () => {
    server.dbGetUserDraftsOnSite.mockImplementation(
      recorded('find drafts', [fgfrDraft, coralDraft, untouchedStart]),
    );

    const started = await startFromScratch(ctx, 'test-site', 'start');

    expect(started).toEqual(START_PAGE);
    expectNothingCreated();
  });

  it('counts a draft opened with Submit To on a finished work as in progress', async () => {
    server.dbGetUserDraftsOnSite.mockImplementation(recorded('find drafts', [coralDraft]));

    const started = await startFromScratch(ctx, 'test-site', 'start');

    expect(started).toEqual(START_PAGE);
    expectNothingCreated();
  });

  it('skips a draft the author can no longer change', async () => {
    server.dbGetUserDraftsOnSite.mockImplementation(recorded('find drafts', [fgfrDraft]));
    server.userCanChangeDraft.mockResolvedValue(false);

    const started = await startFromScratch(ctx, 'test-site', 'start');

    expect(started).toEqual({
      ok: true,
      path: '/app/works/w_new/site/test-site/submission/sv_new',
    });
  });

  it('counts a start with figures but no manuscript as in progress, so a second work is not created', async () => {
    server.dbGetUserDraftsOnSite.mockImplementation(recorded('find drafts', [startWithFigures]));

    const started = await startFromScratch(ctx, 'test-site', 'start');

    expect(started).toEqual(START_PAGE);
    expectNothingCreated();
  });

  it('counts a start whose questions are answered as in progress, though it has no manuscript yet', async () => {
    server.dbGetUserDraftsOnSite.mockImplementation(recorded('find drafts', [scopeAnswered]));

    const started = await startFromScratch(ctx, 'test-site', 'start');

    expect(started).toEqual(START_PAGE);
    expectNothingCreated();
  });

  describe('starting a new submission on purpose', () => {
    it('creates a work even with a draft in progress', async () => {
      server.dbGetUserDraftsOnSite.mockImplementation(recorded('find drafts', [fgfrDraft]));

      const started = await startFromScratch(ctx, 'test-site', 'start-new');

      expect(started).toEqual({
        ok: true,
        path: '/app/works/w_new/site/test-site/submission/sv_new',
      });
      expect(steps).toEqual([
        'lock',
        'find drafts',
        'create work',
        'create draft',
        'commit',
        'event',
      ]);
    });

    it('opens the start that has no files yet instead, so a double click makes one work', async () => {
      server.dbGetUserDraftsOnSite.mockImplementation(
        recorded('find drafts', [fgfrDraft, untouchedStart]),
      );

      const started = await startFromScratch(ctx, 'test-site', 'start-new');

      expect(started).toEqual({
        ok: true,
        path: '/app/works/w_started/site/test-site/submission/sv_started',
      });
      expectNothingCreated();
    });

    it('never reuses a start whose questions are answered as the new start', async () => {
      server.dbGetUserDraftsOnSite.mockImplementation(recorded('find drafts', [scopeAnswered]));

      const started = await startFromScratch(ctx, 'test-site', 'start-new');

      expect(started).toMatchObject({ path: '/app/works/w_new/site/test-site/submission/sv_new' });
    });

    it('never reuses a Submit To draft as the new start', async () => {
      server.dbGetUserDraftsOnSite.mockImplementation(recorded('find drafts', [coralDraft]));

      const started = await startFromScratch(ctx, 'test-site', 'start-new');

      expect(started).toMatchObject({ path: '/app/works/w_new/site/test-site/submission/sv_new' });
    });
  });

  it('refuses a site that no create option starts from', async () => {
    const started = await startFromScratch(ctx, 'neuro-letters', 'start');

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

    const started = await startFromScratch(ctx, 'test-site', 'start');

    expect(started).toMatchObject({ ok: false, status: 403 });
    expectNothingCreated();
  });

  it('refuses a user holding work:create but not app:works:create-draft, and creates nothing', async () => {
    server.getUserScopesSet.mockReturnValue(
      new Set(['work:create', 'app:works:upload', 'ext:test-site-bridge:feature']),
    );

    const started = await startFromScratch(ctx, 'test-site', 'start');

    expect(started).toMatchObject({ ok: false, status: 403 });
    expectNothingCreated();
  });

  it("refuses a user without the extension's feature scope, and creates nothing", async () => {
    server.getUserScopesSet.mockReturnValue(
      new Set(['app:works:create-draft', 'app:works:upload']),
    );

    const started = await startFromScratch(ctx, 'test-site', 'start');

    expect(started).toMatchObject({ ok: false, status: 403 });
    expectNothingCreated();
  });

  it('refuses a user who cannot submit to the site, and creates nothing', async () => {
    server.userCanSubmitToSite.mockReturnValue(false);

    const started = await startFromScratch(ctx, 'test-site', 'start');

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
      const started = await startFromScratch(asUser({ roles: [] }), 'test-site', 'start');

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
        'start',
      );

      expect(started).toMatchObject({ ok: false, status: 403 });
      expectNothingCreated();
    });

    it("starts the draft for a user with the operating extension's submit scope", async () => {
      const roles = [{ role: { scopes: ['ext:test-extension:feature'] } }];
      const started = await startFromScratch(asUser({ roles }), 'test-site', 'start');

      expect(started).toMatchObject({ ok: true });
      expect(server.createDraft).toHaveBeenCalledOnce();
    });
  });

  it('says the site is not taking uploads when no collection is open, before creating a work', async () => {
    server.dbGetCategorizeData.mockResolvedValue({
      collections: [{ ...openCollection, open: false }],
      siteKinds: [articleKind],
    });

    const started = await startFromScratch(ctx, 'test-site', 'start');

    expect(started).toEqual({ ok: false, status: 409, message: NOT_TAKING_UPLOADS });
    expectNothingCreated();
  });

  it('says the site is not taking uploads when its open collection has no kinds, before creating a work', async () => {
    server.dbGetCategorizeData.mockResolvedValue({
      collections: [{ ...openCollection, kinds: [] }],
      siteKinds: [],
    });

    const started = await startFromScratch(ctx, 'test-site', 'start');

    expect(started).toEqual({ ok: false, status: 409, message: NOT_TAKING_UPLOADS });
    expectNothingCreated();
  });

  it('says the site is not taking uploads when its form has no Files step, before creating a work', async () => {
    forms.template = withoutFiles;

    const started = await startFromScratch(ctx, 'test-site', 'start');

    expect(started).toEqual({ ok: false, status: 409, message: NOT_TAKING_UPLOADS });
    expect(server.dbGetCategorizeData).not.toHaveBeenCalled();
    expectNothingCreated();
  });
});

describe('listDraftsInProgress', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    server.userCanChangeDraft.mockResolvedValue(true);
    server.dbGetUserDraftsOnSite.mockResolvedValue([fgfrDraft, untouchedStart, coralDraft]);
    draftForm.mockImplementation(() => forms.template);
  });

  it('lists the drafts in progress as the query orders them, leaving out an untouched start', async () => {
    const listed = await listDraftsInProgress(ctx, 'test-site');

    expect(listed).toEqual([
      {
        submissionVersionId: 'sv_fgfr',
        workId: 'w_fgfr',
        workVersionId: 'wv_fgfr',
        path: '/app/works/w_fgfr/site/test-site/submission/sv_fgfr',
        workTitle: 'FGFR signaling in zebrafish fin regeneration',
        dateCreated: '2026-11-20T09:00:00.000Z',
        dateModified: '2026-11-23T16:00:00.000Z',
        stepTitle: 'Preview & submit',
        fileCount: 2,
      },
      {
        submissionVersionId: 'sv_coral',
        workId: 'w_coral',
        workVersionId: 'wv_coral',
        path: '/app/works/w_coral/site/test-site/submission/sv_coral',
        workTitle: 'Coral heat stress and symbiont loss',
        dateCreated: '2026-11-20T09:00:00.000Z',
        dateModified: '2026-11-10T12:00:00.000Z',
        stepTitle: 'Files',
        fileCount: 0,
      },
    ]);
  });

  it('leaves out a draft the author can no longer change', async () => {
    server.userCanChangeDraft.mockImplementation(async (_user, workId) => workId !== 'w_coral');

    const listed = await listDraftsInProgress(ctx, 'test-site');

    expect(listed.map(({ submissionVersionId }) => submissionVersionId)).toEqual(['sv_fgfr']);
  });

  it('shows the step where each draft stopped in the form the draft page opens', async () => {
    await listDraftsInProgress(ctx, 'test-site');

    expect(draftForm).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({
        stamp: { template: 'test-site-upload', version: 1 },
        workVersionDraft: true,
      }),
    );
    expect(draftForm).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({
        stamp: { template: 'test-site-upload', version: 1 },
        workVersionDraft: false,
      }),
    );
  });

  it('leaves out a draft whose form the draft page cannot open', async () => {
    draftForm.mockImplementation((_ctx, { workVersionDraft }) =>
      workVersionDraft ? forms.template : undefined,
    );

    const listed = await listDraftsInProgress(ctx, 'test-site');

    expect(listed.map(({ submissionVersionId }) => submissionVersionId)).toEqual(['sv_fgfr']);
  });

  it('lists nothing when the site refuses to start', async () => {
    server.userCanSubmitToSite.mockReturnValue(false);

    const listed = await listDraftsInProgress(ctx, 'test-site');

    expect(listed).toEqual([]);
    expect(server.dbGetUserDraftsOnSite).not.toHaveBeenCalled();
  });
});
