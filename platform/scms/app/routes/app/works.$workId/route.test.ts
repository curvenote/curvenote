/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsCore from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';

const {
  createDraft,
  versionsCreate,
  reopenDraft,
  createDraftOnSubmission,
  dbAttachMetadataToWorkVersions,
  dbGetCheckServiceRunsByWorkVersionIds,
  dbGetLinkedJobsByWorkVersionIds,
  dbGetWorkActivities,
  dbGetSubmitToSites,
  dbGetWorkOwnerName,
  dbGetWorkUsers,
  findFirstSubmission,
  findFirstWorkVersion,
  findFirstSubmissionVersion,
  findUniqueSite,
  loadCheckMaintenanceByServiceIds,
  notifyNewSubmissionCreated,
  notifySubmissionVersionCreated,
  userCanSubmitToSite,
  userHasScope,
  userHasWorkScope,
  withSecureWorkContext,
  cloneDraftWorkVersionFromSource,
  getUserScopesSet,
  scopeHolderFor,
  executeRaw,
  mockServerExtensions,
  createReturningVersion,
  setArchived,
  userCanChangeDraft,
  dbGetUserFormDraftsOnWork,
} = vi.hoisted(() => ({
  createDraft: vi.fn(),
  versionsCreate: vi.fn(),
  reopenDraft: vi.fn(),
  createDraftOnSubmission: vi.fn(),
  dbAttachMetadataToWorkVersions: vi.fn(),
  dbGetCheckServiceRunsByWorkVersionIds: vi.fn(),
  dbGetLinkedJobsByWorkVersionIds: vi.fn(),
  dbGetWorkActivities: vi.fn(),
  dbGetSubmitToSites: vi.fn(),
  dbGetWorkOwnerName: vi.fn(),
  dbGetWorkUsers: vi.fn(),
  findFirstSubmission: vi.fn(),
  findFirstWorkVersion: vi.fn(),
  findFirstSubmissionVersion: vi.fn(),
  findUniqueSite: vi.fn(),
  loadCheckMaintenanceByServiceIds: vi.fn(),
  notifyNewSubmissionCreated: vi.fn(async () => undefined),
  notifySubmissionVersionCreated: vi.fn(async () => undefined),
  userCanSubmitToSite: vi.fn(),
  userHasScope: vi.fn(),
  userHasWorkScope: vi.fn(),
  withSecureWorkContext: vi.fn(),
  cloneDraftWorkVersionFromSource: vi.fn(),
  getUserScopesSet: vi.fn(() => new Set(['app:works:upload'])),
  // What the browser sees, built from the mocked scopes (no admin in these tests)
  scopeHolderFor: vi.fn(() => ({ scopes: ['app:works:upload'], admin_bypass: false })),
  executeRaw: vi.fn(),
  mockServerExtensions: [] as Array<
    Pick<ScmsCore.ServerExtension, 'id'> & Partial<ScmsCore.ServerExtension>
  >,
  createReturningVersion: vi.fn(),
  setArchived: vi.fn(),
  userCanChangeDraft: vi.fn(),
  dbGetUserFormDraftsOnWork: vi.fn(),
}));

const articleForm: ScmsCore.FormTemplate = {
  id: 'curvenote-article',
  version: 1,
  title: 'Curvenote article',
  steps: [{ type: 'kind-and-collection', title: 'Categorize' }],
};

const preprintForm: ScmsCore.FormTemplate = {
  id: 'deposit-form',
  version: 1,
  title: 'Deposit',
  steps: [{ type: 'preview', title: 'Preview & submit' }],
};

const bridgeExtension: ScmsCore.ServerExtension = {
  id: 'deposit-ext',
  name: 'Deposit',
  description: 'Deposit extension',
  registerNavigation: () => [],
  getFormTemplates: () => ({ templates: [preprintForm], defaultTemplate: preprintForm.id }),
  getOperatedSites: () => ['deposit-site'],
};

const sitesExtension: ScmsCore.ServerExtension = {
  id: 'sites',
  name: 'Sites',
  description: 'Site management UI',
  registerNavigation: () => [],
  getFormTemplates: () => ({ templates: [articleForm], defaultTemplate: articleForm.id }),
};

vi.mock('@curvenote/scms-server', () => ({
  withSecureWorkContext,
  dbCreateDraftWorkVersion: vi.fn(),
  metadataForNewDraftFileWorkVersion: vi.fn(),
  cloneDraftWorkVersionFromSource,
  getUserScopesSet,
  scopeHolderFor,
  userCanSubmitToSite,
  userHasScope,
  userHasWorkScope,
  getPrismaClient: vi.fn(async () => ({
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        $executeRaw: executeRaw,
        submission: {
          findFirst: findFirstSubmission,
        },
      }),
    ),
    site: {
      findUnique: findUniqueSite,
    },
    submission: {
      findFirst: findFirstSubmission,
    },
    workVersion: {
      findFirst: findFirstWorkVersion,
    },
    submissionVersion: {
      findFirst: findFirstSubmissionVersion,
    },
  })),
  SiteContextWithUser: vi.fn(function SiteContextWithUser(ctx, site) {
    return { ...ctx, site };
  }),
  sites: {
    submissions: {
      drafts: {
        create: createDraft,
        createOnSubmission: createDraftOnSubmission,
        reopen: reopenDraft,
        categorizeCollectionOrder: [],
        userCanChangeDraft,
        dbGetUserFormDraftsOnWork,
      },
      createReturningVersion,
      notifyNewSubmissionCreated,
      versions: {
        create: versionsCreate,
        notifySubmissionVersionCreated,
      },
    },
  },
  works: {
    setArchived,
    formatWorkDTO: vi.fn((_ctx, _work, version) => ({
      id: 'work-1',
      title: version.title,
      links: {},
    })),
  },
}));

vi.mock('./checkServiceVisibility.server', () => ({
  checkServicesForUser: vi.fn(() => ({ visible: [], hiddenIds: [] })),
}));

vi.mock('@curvenote/scms-core', async () => {
  // Pull the real resolver through instead of hand-copying its body, so these route
  // tests exercise the actual routing logic and catch regressions if it changes. The
  // function is pure, so only it is un-mocked while the rest of the module stays stubbed.
  const {
    resolveSubmitToSiteExtension,
    workCreateOptionsForResume,
    isOnCreateFormPath,
    resolveDraftResumePath,
    resolveExtensionTimelineDescriptors,
    WorkContents,
    buildWorkVersionNumberByIdMap,
    compareWorkVersionsByDateCreatedDesc,
    siteLogosFromMetadata,
    getEnabledExtensionConfigs,
    isUnfinishedVersionStatus,
    defaultCategorizeChoice,
    isFormDraft,
    getSiteFormTemplate,
    WORK_VERSION_DOCX_MIME,
    workContainsMyst,
    cn,
  } = await vi.importActual<typeof ScmsCore>('@curvenote/scms-core');
  return {
    cn,
    MainWrapper: vi.fn(),
    SecondaryNav: vi.fn(),
    WorkHeader: vi.fn(),
    getBrandingFromMetaMatches: vi.fn(() => ({ title: 'SCMS' })),
    joinPageTitle: vi.fn((title: string | undefined, suffix: string) => `${title ?? ''} ${suffix}`),
    TrackEvent: {
      WORK_VIEWED: 'WORK_VIEWED',
    },
    getWorkflows: vi.fn(() => ({ SIMPLE: {} })),
    registerExtensionWorkflows: vi.fn(() => ({})),
    getExtensionCheckServicesFromServerConfig: vi.fn(() => []),
    resolveExtensionTimelineDescriptors,
    getEnabledExtensionConfigs,
    isUnfinishedVersionStatus,
    loadCheckMaintenanceByServiceIds,
    CheckMaintenanceProvider: vi.fn(({ children }) => children),
    scopes: {
      app: {
        works: {
          upload: 'app:works:upload',
          submitToSite: 'app:works:submit-to-site',
          archive: { feature: 'app:works:archive:feature' },
        },
      },
      site: {
        submissions: {
          create: 'site:submissions:create',
        },
      },
      work: {
        id: {
          read: 'work:id:read',
          update: 'work:update',
          archive: 'work:archive',
          users: {
            read: 'work:users:read',
          },
          submissions: {
            create: 'work:submissions:create',
            submit: 'work:submissions:submit',
          },
          checks: {
            dispatch: 'work:id:checks:dispatch',
          },
        },
      },
    },
    BUILTIN_ARTICLE_WORK_CREATE_OPTION_ID: 'article',
    resolveCreateNewVersionOption: vi.fn(() => ({
      ok: true,
      option: { id: 'article', extensionId: undefined },
    })),
    invokeExtensionCreateWorkVersion: vi.fn(),
    defaultCategorizeChoice,
    isFormDraft,
    getSiteFormTemplate,
    resolveSubmitToSiteExtension,
    workCreateOptionsForResume,
    isOnCreateFormPath,
    resolveDraftResumePath,
    WorkContents,
    buildWorkVersionNumberByIdMap,
    compareWorkVersionsByDateCreatedDesc,
    siteLogosFromMetadata,
    WORK_VERSION_DOCX_MIME,
    workContainsMyst,
  };
});

vi.mock('./menu', () => ({
  buildMenu: vi.fn(() => []),
}));

vi.mock('./db.server', () => ({
  dbAttachMetadataToWorkVersions,
  dbGetCheckServiceRunsByWorkVersionIds,
  dbGetLinkedJobsByWorkVersionIds,
  dbGetLatestWorkVersionForWork: vi.fn(),
  dbGetWorkActivities,
  dbGetWorkOwnerName,
  dbGetWorkVersionsWithSubmissionVersions: vi.fn(async () => [
    {
      id: 'wv-1',
      title: 'Version 1',
      draft: false,
      date_created: '2026-01-01T00:00:00.000Z',
      date_modified: '2026-01-01T00:00:00.000Z',
      authors: [],
      author_details: [],
      submissionVersions: [],
    },
  ]),
  dbGetSubmitToSites,
}));

vi.mock('../works.$workId.users/db.server', () => ({
  dbGetWorkUsers,
  dtoWorkUsers: vi.fn(() => []),
}));

vi.mock('./utils.server', () => ({
  getUniqueSubmissions: vi.fn(() => []),
}));

vi.mock('./metadata.server', () => ({
  computeCanResumeDraftUpload: vi.fn(() => false),
  getLicenseDisplayFromMetadata: vi.fn(() => null),
  resolveWorkVersionDoi: vi.fn((versionDoi: string | null | undefined) => versionDoi ?? null),
  signVersionFilesForClient: vi.fn(async () => undefined),
}));

vi.mock('../../../extensions/client', () => ({
  extensions: [],
}));

vi.mock('../../../extensions/server', () => ({
  get extensions() {
    return mockServerExtensions;
  },
}));

vi.mock('./actionHelpers.server', () => ({
  exportToPdfAction: vi.fn(),
}));

vi.mock('./relations.server', () => ({
  loadWorkRelationsForTimeline: vi.fn(async () => []),
}));

const { action, loader } = await import('./route');
const { getUniqueSubmissions } = await import('./utils.server');

type WorkRouteLoaderData = Exclude<Awaited<ReturnType<typeof loader>>, Response>;

function expectLoaderData(result: Awaited<ReturnType<typeof loader>>): WorkRouteLoaderData {
  expect(result).not.toBeInstanceOf(Response);
  return result as WorkRouteLoaderData;
}

function submitReadySiteFields() {
  return {
    submissionKinds: [{ id: 'kind-1', default: true }],
    collections: [
      {
        id: 'collection-1',
        default: true,
        open: true,
        kindsInCollection: [{ kind: { id: 'kind-1', default: true } }],
      },
    ],
  };
}

function submitSite(name: string, fields: { private?: boolean; external?: boolean } = {}) {
  return {
    id: `site-${name}`,
    name,
    title: name,
    private: false,
    restricted: false,
    external: false,
    domains: [],
    ...submitReadySiteFields(),
    ...fields,
  };
}

function createSubmitToSiteRequest(siteName = 'private-site', workVersionId = 'wv-1'): Request {
  const formData = new FormData();
  formData.set('intent', 'submit-to-site');
  formData.set('siteName', siteName);
  formData.set('workVersionId', workVersionId);
  return new Request('http://localhost/app/works/work-1', {
    method: 'POST',
    body: formData,
  });
}

describe('work submit-to-site route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockServerExtensions.splice(0, mockServerExtensions.length, sitesExtension);
    withSecureWorkContext.mockResolvedValue({
      user: {
        id: 'user-1',
        system_scopes: ['app:works:submit-to-site'],
        site_roles: [],
      },
      work: { id: 'work-1' },
      workDTO: { title: 'Work 1' },
      $config: { app: { extensions: { sites: {}, 'deposit-ext': {} } } },
      trackEvent: vi.fn(),
      analytics: { flush: vi.fn() },
    });
    userHasScope.mockImplementation((_user, scope) => scope === 'app:works:submit-to-site');
    userCanSubmitToSite.mockReturnValue(true);
    userHasWorkScope.mockReturnValue(true);
    findUniqueSite.mockResolvedValue(submitSite('private-site', { private: true }));
    findFirstSubmission.mockResolvedValue(null);
    findFirstWorkVersion.mockResolvedValue({ id: 'wv-1' });
    findFirstSubmissionVersion.mockResolvedValue(null);
    createDraft.mockResolvedValue({
      id: 'sv-1',
      submission: { versions: [{ id: 'sv-1' }] },
    });
    dbAttachMetadataToWorkVersions.mockImplementation(async (versions) => versions);
    dbGetWorkOwnerName.mockResolvedValue('Owner');
    dbGetWorkActivities.mockResolvedValue([]);
    dbGetCheckServiceRunsByWorkVersionIds.mockResolvedValue({});
    dbGetLinkedJobsByWorkVersionIds.mockResolvedValue({});
    dbGetWorkUsers.mockResolvedValue([]);
    loadCheckMaintenanceByServiceIds.mockResolvedValue({});
  });

  it('refuses a site whose submit gate turns the user away', async () => {
    userCanSubmitToSite.mockReturnValue(false);
    const response = await action({
      request: createSubmitToSiteRequest(),
      params: { workId: 'work-1' },
    } as never);
    const status = 'init' in response ? response.init?.status : 200;
    const body = 'data' in response ? response.data : response;

    expect(status).toBe(403);
    expect(body).toMatchObject({
      success: false,
      intent: 'submit-to-site',
    });
    expect(createDraft).not.toHaveBeenCalled();
  });

  it("refuses a work's viewer, who can't create submissions, without opening a draft", async () => {
    userHasWorkScope.mockImplementation((_user, scope) => scope === 'work:id:read');
    const response = await action({
      request: createSubmitToSiteRequest(),
      params: { workId: 'work-1' },
    } as never);
    const status = 'init' in response ? response.init?.status : 200;
    const body = 'data' in response ? response.data : response;

    expect(status).toBe(403);
    expect(body).toMatchObject({
      success: false,
      intent: 'submit-to-site',
      error: 'You do not have permission to submit this work',
    });
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('tells a contributor that only an owner can submit, without opening a draft', async () => {
    userHasWorkScope.mockImplementation((_user, scope) => scope !== 'work:submissions:submit');
    findUniqueSite.mockResolvedValue(submitSite('public-site'));

    const response = await action({
      request: createSubmitToSiteRequest('public-site'),
      params: { workId: 'work-1' },
    } as never);
    const status = 'init' in response ? response.init?.status : 200;
    const body = 'data' in response ? response.data : response;

    expect(status).toBe(403);
    expect(body).toMatchObject({
      success: false,
      error: 'Only an owner of this work can submit it to public-site',
    });
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('opens the form of the extension that operates the site', async () => {
    mockServerExtensions.push(bridgeExtension);
    findUniqueSite.mockResolvedValue(submitSite('deposit-site', { external: true }));

    await action({
      request: createSubmitToSiteRequest('deposit-site'),
      params: { workId: 'work-1' },
    } as never);

    expect(createDraft).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      preprintForm,
      expect.anything(),
    );
  });

  describe('with the real submit gate', () => {
    const gatedExtension: ScmsCore.ServerExtension = {
      id: 'test-ext',
      name: 'Test',
      description: 'Operates test-site',
      registerNavigation: () => [],
      getOperatedSites: () => ['test-site'],
      getSiteSubmitScope: () => 'ext:test-ext:feature',
    };

    async function submitAs(user: Record<string, unknown>, site: ReturnType<typeof submitSite>) {
      withSecureWorkContext.mockResolvedValue({
        ...(await withSecureWorkContext.getMockImplementation()?.()),
        user: { id: 'user-1', system_scopes: ['app:works:submit-to-site'], roles: [], ...user },
      });
      findUniqueSite.mockResolvedValue(site);
      const response = await action({
        request: createSubmitToSiteRequest(site.name),
        params: { workId: 'work-1' },
      } as never);
      return {
        status: 'init' in response ? response.init?.status : 200,
        body: 'data' in response ? response.data : response,
      };
    }

    beforeEach(async () => {
      const actual = await vi.importActual<typeof ScmsServer>('@curvenote/scms-server');
      userCanSubmitToSite.mockImplementation(actual.userCanSubmitToSite);
      mockServerExtensions.push(gatedExtension);
    });

    it("refuses an external site to a user without its extension's submit scope", async () => {
      const { status, body } = await submitAs(
        { site_roles: [] },
        submitSite('test-site', { external: true }),
      );

      expect(status).toBe(403);
      expect(body).toMatchObject({
        success: false,
        error: 'You do not have permission to submit to this site',
      });
      expect(createDraft).not.toHaveBeenCalled();
    });

    it('refuses an external site to a user who has only a site role on it', async () => {
      const { status } = await submitAs(
        { site_roles: [{ site: { name: 'test-site' }, role: 'SUBMITTER' }] },
        submitSite('test-site', { private: true, external: true }),
      );

      expect(status).toBe(403);
      expect(createDraft).not.toHaveBeenCalled();
    });

    it("submits to an external site for a user with its extension's submit scope", async () => {
      const { body } = await submitAs(
        { site_roles: [], roles: [{ role: { scopes: ['ext:test-ext:feature'] } }] },
        submitSite('test-site', { external: true }),
      );

      expect(body).toMatchObject({ success: true, siteName: 'test-site' });
      expect(createDraft).toHaveBeenCalled();
    });

    it("lists an external site under Submit to only for users with its extension's scope", async () => {
      const sites = ['test-site', 'public-site'].map((name) => ({
        ...submitSite(name, { external: name === 'test-site' }),
        description: null,
        metadata: {},
      }));
      dbGetSubmitToSites.mockResolvedValue(sites);
      const offeredTo = async (user: Record<string, unknown>) => {
        withSecureWorkContext.mockResolvedValue({
          ...(await withSecureWorkContext.getMockImplementation()?.()),
          user: { id: 'user-1', system_scopes: ['app:works:submit-to-site'], roles: [], ...user },
        });
        const result = expectLoaderData(
          await loader({
            request: new Request('http://localhost/app/works/work-1/details'),
            params: { workId: 'work-1' },
          } as never),
        );
        return result.submitToVenue.sites.map((site) => site.name);
      };

      expect(await offeredTo({ roles: [{ role: { scopes: ['ext:test-ext:feature'] } }] })).toEqual([
        'test-site',
        'public-site',
      ]);
      expect(
        await offeredTo({ site_roles: [{ site: { name: 'test-site' }, role: 'SUBMITTER' }] }),
      ).toEqual(['public-site']);
    });

    it("still lets a site role open a private site that isn't external", async () => {
      const { body } = await submitAs(
        { site_roles: [{ site: { name: 'private-site' }, role: 'SUBMITTER' }] },
        submitSite('private-site', { private: true }),
      );

      expect(body).toMatchObject({ success: true, siteName: 'private-site' });
    });
  });

  it('submits to an external site once the submit gate lets the user through', async () => {
    findUniqueSite.mockResolvedValue(submitSite('external-site', { external: true }));

    const response = await action({
      request: createSubmitToSiteRequest('external-site'),
      params: { workId: 'work-1' },
    } as never);

    const body = 'data' in response ? response.data : response;

    expect(body).toMatchObject({
      success: true,
      intent: 'submit-to-site',
      siteName: 'external-site',
      submissionVersionId: 'sv-1',
    });
    expect(createDraft).toHaveBeenCalled();
    expect(notifyNewSubmissionCreated).not.toHaveBeenCalled();
  });

  it('submits straight to the editors when no extension provides a form', async () => {
    mockServerExtensions.length = 0;
    findUniqueSite.mockResolvedValue(submitSite('public-site'));
    createReturningVersion.mockResolvedValue({ id: 'sv-pending', submission: { id: 'sub-1' } });

    const response = await action({
      request: createSubmitToSiteRequest('public-site'),
      params: { workId: 'work-1' },
    } as never);
    const body = 'data' in response ? response.data : response;

    expect(body).toMatchObject({ success: true, submissionVersionId: 'sv-pending' });
    expect(createDraft).not.toHaveBeenCalled();
    expect(notifyNewSubmissionCreated).toHaveBeenCalled();
  });

  it('exposes external sites first when the user can submit to them', async () => {
    dbGetSubmitToSites.mockResolvedValue([
      {
        id: 'site-external',
        name: 'external-site',
        title: 'External Site',
        description: null,
        metadata: { logo: 'external.png' },
        external: true,
        private: false,
        restricted: false,
        ...submitReadySiteFields(),
      },
      {
        id: 'site-public',
        name: 'public-site',
        title: 'Public Site',
        description: null,
        metadata: { logo: 'public.png' },
        external: false,
        private: false,
        restricted: false,
        ...submitReadySiteFields(),
      },
      {
        id: 'site-private',
        name: 'private-site',
        title: 'Private Site',
        description: null,
        metadata: { logo: 'private.png' },
        external: false,
        private: true,
        restricted: false,
        submissionKinds: [],
        collections: [
          { id: 'collection-closed', default: true, open: false, kindsInCollection: [] },
        ],
      },
      {
        id: 'site-allowed',
        name: 'allowed-site',
        title: 'Allowed Site',
        description: null,
        metadata: { logo: 'allowed.png' },
        external: false,
        private: true,
        restricted: false,
        ...submitReadySiteFields(),
      },
      {
        id: 'site-no-kind',
        name: 'no-kind-site',
        title: 'No Kind Site',
        description: null,
        metadata: { logo: 'no-kind.png' },
        external: false,
        private: false,
        restricted: false,
        submissionKinds: [],
        collections: [
          {
            id: 'collection-open',
            default: true,
            open: true,
            kindsInCollection: [],
          },
        ],
      },
    ]);

    const result = expectLoaderData(
      await loader({
        request: new Request('http://localhost/app/works/work-1/details'),
        params: { workId: 'work-1' },
      } as never),
    );

    expect(result.submitToVenue.sites.map((site) => site.name)).toEqual([
      'external-site',
      'public-site',
      'allowed-site',
    ]);
    expect(result.submitToVenue.sites[0]).not.toHaveProperty('private');
    expect(result.submitToVenue.sites[0]).not.toHaveProperty('restricted');
  });

  describe('open drafts for the work menu', () => {
    const testSiteDraft = {
      submissionVersionId: 'sv_draft',
      site: { name: 'test-site', title: 'Test Site', metadata: {} },
    };

    async function loadDetails() {
      return expectLoaderData(
        await loader({
          request: new Request('http://localhost/app/works/work-1/details'),
          params: { workId: 'work-1' },
        } as never),
      );
    }

    beforeEach(() => {
      dbGetSubmitToSites.mockResolvedValue([]);
      dbGetUserFormDraftsOnWork.mockResolvedValue([testSiteDraft]);
    });

    it('lists the open drafts for a user who can change them', async () => {
      userCanChangeDraft.mockResolvedValue(true);

      expect((await loadDetails()).openDrafts).toEqual([testSiteDraft]);
      expect(dbGetUserFormDraftsOnWork).toHaveBeenCalledWith('work-1', 'user-1');
    });

    it('lists none for a user the draft page would turn away', async () => {
      userCanChangeDraft.mockResolvedValue(false);

      expect((await loadDetails()).openDrafts).toEqual([]);
      expect(dbGetUserFormDraftsOnWork).not.toHaveBeenCalled();
    });
  });

  it('keeps sites with an existing work submission even when collections are closed', async () => {
    vi.mocked(getUniqueSubmissions).mockReturnValueOnce([
      {
        id: 'submission-1',
        site_id: 'site-existing',
        site: { id: 'site-existing', name: 'existing-site', title: 'Existing Site' },
        collection: { workflow: 'SIMPLE' },
        versions: [{ id: 'sv-1', status: 'PUBLISHED' }],
      },
    ] as never);
    dbGetSubmitToSites.mockResolvedValue([
      {
        id: 'site-existing',
        name: 'existing-site',
        title: 'Existing Site',
        description: null,
        metadata: {},
        external: false,
        private: false,
        restricted: false,
        submissionKinds: [],
        collections: [
          { id: 'collection-closed', default: true, open: false, kindsInCollection: [] },
        ],
      },
    ]);

    const result = expectLoaderData(
      await loader({
        request: new Request('http://localhost/app/works/work-1/details'),
        params: { workId: 'work-1' },
      } as never),
    );

    expect(result.submitToVenue.sites.map((site) => site.name)).toEqual(['existing-site']);
  });

  it('offers a contributor only the sites an extension submits to', async () => {
    userHasWorkScope.mockImplementation((_user, scope) => scope !== 'work:submissions:submit');
    mockServerExtensions.push(
      { id: 'deposit-ext', getOperatedSites: () => ['deposit-site'], submitToSite: vi.fn() },
      { id: 'other-ext', getOperatedSites: () => ['other-site'] },
    );
    dbGetSubmitToSites.mockResolvedValue(
      ['public-site', 'deposit-site', 'other-site'].map((name) => ({
        id: `site-${name}`,
        name,
        title: name,
        description: null,
        metadata: {},
        external: false,
        private: false,
        restricted: false,
        ...submitReadySiteFields(),
      })),
    );

    const result = expectLoaderData(
      await loader({
        request: new Request('http://localhost/app/works/work-1/details'),
        params: { workId: 'work-1' },
      } as never),
    );

    expect(result.submitToVenue.sites.map((site) => site.name)).toEqual(['deposit-site']);
  });

  it('offers a contributor every site when no extension provides a form', async () => {
    mockServerExtensions.length = 0;
    userHasWorkScope.mockImplementation((_user, scope) => scope !== 'work:submissions:submit');
    dbGetSubmitToSites.mockResolvedValue(
      ['public-site', 'other-site'].map((name) => ({
        id: `site-${name}`,
        name,
        title: name,
        description: null,
        metadata: {},
        external: false,
        private: false,
        restricted: false,
        ...submitReadySiteFields(),
      })),
    );

    const result = expectLoaderData(
      await loader({
        request: new Request('http://localhost/app/works/work-1/details'),
        params: { workId: 'work-1' },
      } as never),
    );

    expect(result.submitToVenue.sites.map((site) => site.name)).toEqual([
      'public-site',
      'other-site',
    ]);
  });

  it('returns the existing submission version when the selected version is already submitted', async () => {
    findUniqueSite.mockResolvedValue(submitSite('public-site'));
    findFirstSubmission.mockResolvedValue({
      id: 'submission-1',
      versions: [{ id: 'sv-1', work_version_id: 'wv-1', status: 'PENDING' }],
    });

    const response = await action({
      request: createSubmitToSiteRequest('public-site', 'wv-1'),
      params: { workId: 'work-1' },
    } as never);

    expect(response).toMatchObject({
      success: true,
      intent: 'submit-to-site',
      siteName: 'public-site',
      submissionVersionId: 'sv-1',
      alreadySubmitted: true,
    });
    expect(createDraftOnSubmission).not.toHaveBeenCalled();
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('rejects submit-to-site when an older completed work version is requested', async () => {
    findUniqueSite.mockResolvedValue(submitSite('public-site'));
    findFirstWorkVersion.mockResolvedValue({ id: 'wv-2' });

    const response = await action({
      request: createSubmitToSiteRequest('public-site', 'wv-1'),
      params: { workId: 'work-1' },
    } as never);

    const status = 'init' in response ? response.init?.status : 200;
    const body = 'data' in response ? response.data : response;

    expect(status).toBe(400);
    expect(body).toMatchObject({
      success: false,
      intent: 'submit-to-site',
      error: expect.stringContaining('Only the latest completed version'),
    });
    expect(createDraftOnSubmission).not.toHaveBeenCalled();
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('delegates to an extension that operates the site and declares submitToSite', async () => {
    const submitToSite = vi.fn().mockResolvedValue({
      success: true,
      submissionVersionId: 'sv-ext',
      redirectPath: '/app/works/work-1/site/deposit-site/deposit/sv-ext',
    });
    mockServerExtensions.push({
      id: 'deposit-ext',
      getOperatedSites: () => ['deposit-site'],
      submitToSite,
    });
    findUniqueSite.mockResolvedValue(submitSite('deposit-site', { private: true, external: true }));

    const response = await action({
      request: createSubmitToSiteRequest('deposit-site', 'wv-1'),
      params: { workId: 'work-1' },
    } as never);

    expect(response).toMatchObject({
      success: true,
      intent: 'submit-to-site',
      siteName: 'deposit-site',
      submissionVersionId: 'sv-ext',
      redirectPath: '/app/works/work-1/site/deposit-site/deposit/sv-ext',
    });
    expect(submitToSite).toHaveBeenCalledWith(
      expect.objectContaining({
        workId: 'work-1',
        workVersionId: 'wv-1',
        siteName: 'deposit-site',
      }),
    );
    // The advisory lock is acquired inside the transaction before the extension
    // handler runs, so concurrent delegated submits serialize.
    const lockSql = executeRaw.mock.calls[0][0] as { values: unknown[] };
    expect(lockSql.values).toContain('work-site-submit:work-1:site-deposit-site');
    expect(executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      submitToSite.mock.invocationCallOrder[0],
    );
    expect(createDraft).not.toHaveBeenCalled();
    expect(createDraftOnSubmission).not.toHaveBeenCalled();
  });

  it('fails when an extension submit handler rejects without falling back to the central route', async () => {
    mockServerExtensions.push({
      id: 'deposit-ext',
      getOperatedSites: () => ['deposit-site'],
      submitToSite: vi.fn().mockRejectedValue(new Error('Deposit service unavailable')),
    });
    findUniqueSite.mockResolvedValue(submitSite('deposit-site', { private: true, external: true }));

    const response = await action({
      request: createSubmitToSiteRequest('deposit-site', 'wv-1'),
      params: { workId: 'work-1' },
    } as never);
    const status = 'init' in response ? response.init?.status : 200;
    const body = 'data' in response ? response.data : response;

    expect(status).toBe(500);
    expect(body).toMatchObject({
      success: false,
      intent: 'submit-to-site',
      error: 'Deposit service unavailable',
    });
    expect(createDraft).not.toHaveBeenCalled();
    expect(createDraftOnSubmission).not.toHaveBeenCalled();
  });

  it('fails when an extension submit handler returns an error without falling back to the central route', async () => {
    mockServerExtensions.push({
      id: 'deposit-ext',
      getOperatedSites: () => ['deposit-site'],
      submitToSite: vi.fn().mockResolvedValue({
        success: false,
        error: 'Extension submission failed',
      }),
    });
    findUniqueSite.mockResolvedValue(submitSite('deposit-site', { private: true, external: true }));

    const response = await action({
      request: createSubmitToSiteRequest('deposit-site', 'wv-1'),
      params: { workId: 'work-1' },
    } as never);
    const status = 'init' in response ? response.init?.status : 200;
    const body = 'data' in response ? response.data : response;

    expect(status).toBe(500);
    expect(body).toMatchObject({
      success: false,
      intent: 'submit-to-site',
      error: 'Extension submission failed',
    });
    expect(createDraft).not.toHaveBeenCalled();
    expect(createDraftOnSubmission).not.toHaveBeenCalled();
  });

  it('uses the central route when an extension operates the site but declares no submit handler', async () => {
    mockServerExtensions.push({
      id: 'deposit-ext',
      getOperatedSites: () => ['deposit-site'],
    });
    findUniqueSite.mockResolvedValue(submitSite('deposit-site', { private: true, external: true }));

    const response = await action({
      request: createSubmitToSiteRequest('deposit-site', 'wv-1'),
      params: { workId: 'work-1' },
    } as never);

    expect(response).toMatchObject({
      success: true,
      intent: 'submit-to-site',
      siteName: 'deposit-site',
      submissionVersionId: 'sv-1',
    });
    expect(createDraft).toHaveBeenCalled();
  });
});

describe('work create-new-version route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withSecureWorkContext.mockResolvedValue({
      user: {
        id: 'user-1',
        system_scopes: ['app:works:upload'],
        site_roles: [],
      },
      work: {
        id: 'work-1',
        versions: [{ id: 'wv-1', draft: false, title: 'Version 1' }],
      },
      workDTO: { title: 'Work 1' },
      $config: { app: { extensions: {} } },
      trackEvent: vi.fn(),
      analytics: { flush: vi.fn() },
    });
    userHasScope.mockImplementation((_user, scope) => scope === 'app:works:upload');
    dbAttachMetadataToWorkVersions.mockImplementation(async (versions) =>
      versions.map((v: { id: string }) => ({ ...v, metadata: { checks: { enabled: [] } } })),
    );
    cloneDraftWorkVersionFromSource.mockResolvedValue({
      workId: 'work-1',
      workVersionId: 'wv-draft-cloned',
    });
  });

  it('clones from the latest non-draft version for article create-new-version', async () => {
    const formData = new FormData();
    formData.set('intent', 'create-new-version');

    const response = await action({
      request: new Request('http://localhost/app/works/work-1', {
        method: 'POST',
        body: formData,
      }),
      params: { workId: 'work-1' },
    } as never);

    expect(response).toMatchObject({
      success: true,
      intent: 'create-new-version',
      workId: 'work-1',
      workVersionId: 'wv-draft-cloned',
    });
    expect(cloneDraftWorkVersionFromSource).toHaveBeenCalledWith(
      expect.objectContaining({ work: expect.objectContaining({ id: 'work-1' }) }),
      expect.objectContaining({
        workId: 'work-1',
        sourceWorkVersionId: 'wv-1',
        source: 'work-details',
        seedMetadataFromSource: expect.any(Function),
      }),
    );
  });
});

describe('work archive route', () => {
  const archiveRequest = (intent: 'archive' | 'unarchive') => {
    const formData = new FormData();
    formData.set('intent', intent);
    return action({
      request: new Request('http://localhost/app/works/work-1', {
        method: 'POST',
        body: formData,
      }),
      params: { workId: 'work-1' },
    } as never);
  };

  beforeEach(() => {
    vi.clearAllMocks();
    withSecureWorkContext.mockResolvedValue({
      user: { id: 'user-1', system_scopes: [], site_roles: [] },
      work: { id: 'work-1', archived: false, versions: [] },
      $config: { app: { extensions: {} } },
      trackEvent: vi.fn(),
    });
    setArchived.mockResolvedValue(true);
  });

  it('refuses to archive without the archive feature, and changes nothing', async () => {
    userHasScope.mockReturnValue(false);
    const response = await archiveRequest('archive');
    expect(response).toMatchObject({
      init: { status: 403 },
      data: { success: false, intent: 'archive' },
    });
    expect(setArchived).not.toHaveBeenCalled();
  });

  it('archives and unarchives with the archive feature', async () => {
    userHasScope.mockImplementation((_user, scope) => scope === 'app:works:archive:feature');
    await expect(archiveRequest('archive')).resolves.toMatchObject({ success: true });
    await expect(archiveRequest('unarchive')).resolves.toMatchObject({ success: true });
    expect(setArchived).toHaveBeenNthCalledWith(1, expect.anything(), 'work-1', true);
    expect(setArchived).toHaveBeenNthCalledWith(2, expect.anything(), 'work-1', false);
  });
});
