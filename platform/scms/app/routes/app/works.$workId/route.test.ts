/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsCore from '@curvenote/scms-core';

const {
  createReturningVersion,
  createSubmissionVersion,
  dbAttachMetadataToWorkVersions,
  dbGetCheckServiceRunsByWorkVersionIds,
  dbGetLinkedJobsByWorkVersionIds,
  dbGetWorkActivities,
  dbGetWorkOwnerName,
  dbGetWorkUsers,
  findFirstSubmission,
  findFirstWorkVersion,
  findFirstSubmissionVersion,
  findManySites,
  findUniqueSite,
  loadCheckMaintenanceByServiceIds,
  notifyNewSubmissionCreated,
  notifySubmissionVersionCreated,
  userHasScope,
  userHasWorkScope,
  withSecureWorkContext,
  cloneDraftWorkVersionFromSource,
  getUserScopesSet,
  executeRaw,
  mockServerExtensions,
} = vi.hoisted(() => ({
  createReturningVersion: vi.fn(),
  createSubmissionVersion: vi.fn(),
  dbAttachMetadataToWorkVersions: vi.fn(),
  dbGetCheckServiceRunsByWorkVersionIds: vi.fn(),
  dbGetLinkedJobsByWorkVersionIds: vi.fn(),
  dbGetWorkActivities: vi.fn(),
  dbGetWorkOwnerName: vi.fn(),
  dbGetWorkUsers: vi.fn(),
  findFirstSubmission: vi.fn(),
  findFirstWorkVersion: vi.fn(),
  findFirstSubmissionVersion: vi.fn(),
  findManySites: vi.fn(),
  findUniqueSite: vi.fn(),
  loadCheckMaintenanceByServiceIds: vi.fn(),
  notifyNewSubmissionCreated: vi.fn(async () => undefined),
  notifySubmissionVersionCreated: vi.fn(async () => undefined),
  userHasScope: vi.fn(),
  userHasWorkScope: vi.fn(),
  withSecureWorkContext: vi.fn(),
  cloneDraftWorkVersionFromSource: vi.fn(),
  getUserScopesSet: vi.fn(() => new Set(['app:works:upload'])),
  executeRaw: vi.fn(),
  mockServerExtensions: [] as Array<{
    id: string;
    getOperatedSites?: () => string[];
    submitToSite?: (...args: unknown[]) => Promise<unknown>;
  }>,
}));

vi.mock('@curvenote/scms-server', () => ({
  withSecureWorkContext,
  dbCreateDraftWorkVersion: vi.fn(),
  metadataForNewDraftFileWorkVersion: vi.fn(),
  cloneDraftWorkVersionFromSource,
  getUserScopesSet,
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
      findMany: findManySites,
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
      createReturningVersion,
      notifyNewSubmissionCreated,
      versions: {
        create: createSubmissionVersion,
        notifySubmissionVersionCreated,
      },
    },
  },
  works: {
    formatWorkDTO: vi.fn((_ctx, _work, version) => ({
      id: 'work-1',
      title: version.title,
      links: {},
    })),
  },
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
  } = await vi.importActual<typeof ScmsCore>('@curvenote/scms-core');
  return {
    MainWrapper: vi.fn(),
    SecondaryNav: vi.fn(),
    getBrandingFromMetaMatches: vi.fn(() => ({ title: 'SCMS' })),
    joinPageTitle: vi.fn((title: string | undefined, suffix: string) => `${title ?? ''} ${suffix}`),
    TrackEvent: {
      WORK_VIEWED: 'WORK_VIEWED',
    },
    getWorkflows: vi.fn(() => ({ SIMPLE: {} })),
    registerExtensionWorkflows: vi.fn(() => ({})),
    getExtensionCheckServicesFromServerConfig: vi.fn(() => []),
    resolveExtensionTimelineDescriptors,
    loadCheckMaintenanceByServiceIds,
    CheckMaintenanceProvider: vi.fn(({ children }) => children),
    scopes: {
      app: {
        works: {
          upload: 'app:works:upload',
          submitToSite: 'app:works:submit-to-site',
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
          users: {
            read: 'work:users:read',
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
    resolveSubmitToSiteExtension,
    workCreateOptionsForResume,
    isOnCreateFormPath,
    resolveDraftResumePath,
    WorkContents,
    buildWorkVersionNumberByIdMap,
    compareWorkVersionsByDateCreatedDesc,
    siteLogosFromMetadata,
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
  dbDeleteDraftVersionOnWork: vi.fn(),
}));

vi.mock('../works.$workId.users/db.server', () => ({
  dbGetWorkUsers,
  dtoWorkUsers: vi.fn(() => []),
}));

vi.mock('./WorkDetailsCard', () => ({
  WorkDetailsCard: vi.fn(),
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
    mockServerExtensions.length = 0;
    withSecureWorkContext.mockResolvedValue({
      user: {
        id: 'user-1',
        system_scopes: ['app:works:submit-to-site'],
        site_roles: [],
      },
      work: { id: 'work-1' },
      workDTO: { title: 'Work 1' },
      $config: {},
      trackEvent: vi.fn(),
      analytics: { flush: vi.fn() },
    });
    userHasScope.mockImplementation((_user, scope, siteName) => {
      if (scope === 'app:works:submit-to-site') return true;
      return scope === 'site:submissions:create' && siteName === 'allowed-site';
    });
    findUniqueSite.mockResolvedValue({
      id: 'site-private',
      name: 'private-site',
      title: 'Private Site',
      private: true,
      restricted: false,
      external: false,
      domains: [],
      submissionKinds: [{ id: 'kind-1', default: true }],
      collections: [
        {
          id: 'collection-1',
          default: true,
          open: true,
          kindsInCollection: [{ kind: { id: 'kind-1', default: true } }],
        },
      ],
    });
    findFirstSubmission.mockResolvedValue(null);
    findFirstWorkVersion.mockResolvedValue({ id: 'wv-1' });
    findFirstSubmissionVersion.mockResolvedValue(null);
    createReturningVersion.mockResolvedValue({
      id: 'sv-1',
      submission: { versions: [{ id: 'sv-1' }] },
    });
    createSubmissionVersion.mockResolvedValue({ id: 'sv-2', dbo: { id: 'sv-2' } });
    dbAttachMetadataToWorkVersions.mockImplementation(async (versions) => versions);
    dbGetWorkOwnerName.mockResolvedValue('Owner');
    dbGetWorkActivities.mockResolvedValue([]);
    dbGetCheckServiceRunsByWorkVersionIds.mockResolvedValue({});
    dbGetLinkedJobsByWorkVersionIds.mockResolvedValue({});
    dbGetWorkUsers.mockResolvedValue([]);
    loadCheckMaintenanceByServiceIds.mockResolvedValue({});
  });

  it('rejects private site submissions when the user lacks site create scope', async () => {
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
    expect(createReturningVersion).not.toHaveBeenCalled();
  });

  it('allows submissions to public external sites', async () => {
    findUniqueSite.mockResolvedValue({
      id: 'site-external',
      name: 'external-site',
      title: 'External Site',
      private: false,
      restricted: false,
      external: true,
      domains: [],
      submissionKinds: [{ id: 'kind-1', default: true }],
      collections: [
        {
          id: 'collection-1',
          default: true,
          open: true,
          kindsInCollection: [{ kind: { id: 'kind-1', default: true } }],
        },
      ],
    });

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
    expect(createReturningVersion).toHaveBeenCalled();
  });

  it('exposes external sites first when the user can submit to them', async () => {
    findManySites.mockResolvedValue([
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

    expect(findManySites).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ external: 'desc' }, { title: 'asc' }, { name: 'asc' }],
      }),
    );
    expect(result.submitToVenue.sites.map((site) => site.name)).toEqual([
      'external-site',
      'public-site',
      'allowed-site',
    ]);
    expect(result.submitToVenue.sites[0]).not.toHaveProperty('private');
    expect(result.submitToVenue.sites[0]).not.toHaveProperty('restricted');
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
    findManySites.mockResolvedValue([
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

  it('returns the existing submission version when the selected version is already submitted', async () => {
    findUniqueSite.mockResolvedValue({
      id: 'site-public',
      name: 'public-site',
      title: 'Public Site',
      private: false,
      restricted: false,
      external: false,
      domains: [],
      submissionKinds: [{ id: 'kind-1', default: true }],
      collections: [
        {
          id: 'collection-1',
          default: true,
          open: true,
          kindsInCollection: [{ kind: { id: 'kind-1', default: true } }],
        },
      ],
    });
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
    expect(createSubmissionVersion).not.toHaveBeenCalled();
    expect(createReturningVersion).not.toHaveBeenCalled();
  });

  it('rejects submit-to-site when an older completed work version is requested', async () => {
    findUniqueSite.mockResolvedValue({
      id: 'site-public',
      name: 'public-site',
      title: 'Public Site',
      private: false,
      restricted: false,
      external: false,
      domains: [],
      submissionKinds: [{ id: 'kind-1', default: true }],
      collections: [
        {
          id: 'collection-1',
          default: true,
          open: true,
          kindsInCollection: [{ kind: { id: 'kind-1', default: true } }],
        },
      ],
    });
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
    expect(createSubmissionVersion).not.toHaveBeenCalled();
    expect(createReturningVersion).not.toHaveBeenCalled();
  });

  it('creates a new submission version when an already-submitted site receives a newer version', async () => {
    findUniqueSite.mockResolvedValue({
      id: 'site-public',
      name: 'public-site',
      title: 'Public Site',
      private: false,
      restricted: false,
      external: false,
      domains: [],
      submissionKinds: [{ id: 'kind-1', default: true }],
      collections: [
        {
          id: 'collection-1',
          default: true,
          open: true,
          kindsInCollection: [{ kind: { id: 'kind-1', default: true } }],
        },
      ],
    });
    findFirstSubmission.mockResolvedValue({
      id: 'submission-1',
      versions: [{ id: 'sv-1', work_version_id: 'wv-1', status: 'PENDING' }],
    });
    findFirstWorkVersion.mockResolvedValue({ id: 'wv-2' });
    createSubmissionVersion.mockResolvedValue({ id: 'sv-2' });

    const response = await action({
      request: createSubmitToSiteRequest('public-site', 'wv-2'),
      params: { workId: 'work-1' },
    } as never);

    expect(response).toMatchObject({
      success: true,
      intent: 'submit-to-site',
      siteName: 'public-site',
      submissionVersionId: 'sv-2',
    });
    expect(createSubmissionVersion).toHaveBeenCalledWith(
      expect.objectContaining({ site: expect.objectContaining({ name: 'public-site' }) }),
      expect.any(Array),
      'submission-1',
      'wv-2',
      undefined,
      undefined,
      undefined,
      expect.objectContaining({ submission: expect.any(Object) }),
    );
    expect(createReturningVersion).not.toHaveBeenCalled();
  });

  it('creates a new submission version when the latest version for the work version is draft', async () => {
    findUniqueSite.mockResolvedValue({
      id: 'site-public',
      name: 'public-site',
      title: 'Public Site',
      private: false,
      restricted: false,
      external: false,
      domains: [],
      submissionKinds: [{ id: 'kind-1', default: true }],
      collections: [
        {
          id: 'collection-1',
          default: true,
          open: true,
          kindsInCollection: [{ kind: { id: 'kind-1', default: true } }],
        },
      ],
    });
    findFirstSubmission.mockResolvedValue({
      id: 'submission-1',
      versions: [{ id: 'sv-draft', work_version_id: 'wv-1', status: 'DRAFT' }],
    });
    createSubmissionVersion.mockResolvedValue({ id: 'sv-pending', dbo: { id: 'sv-pending' } });

    const response = await action({
      request: createSubmitToSiteRequest('public-site', 'wv-1'),
      params: { workId: 'work-1' },
    } as never);

    expect(response).toMatchObject({
      success: true,
      intent: 'submit-to-site',
      siteName: 'public-site',
      submissionVersionId: 'sv-pending',
    });
    expect(response).not.toHaveProperty('alreadySubmitted');
    expect(createSubmissionVersion).toHaveBeenCalledWith(
      expect.objectContaining({ site: expect.objectContaining({ name: 'public-site' }) }),
      expect.any(Array),
      'submission-1',
      'wv-1',
      undefined,
      undefined,
      undefined,
      expect.objectContaining({ submission: expect.any(Object) }),
    );
    expect(createReturningVersion).not.toHaveBeenCalled();
  });

  it('delegates to an extension that operates the site and declares submitToSite', async () => {
    const submitToSite = vi.fn().mockResolvedValue({
      success: true,
      submissionVersionId: 'sv-ext',
      redirectPath: '/app/works/work-1/site/pmc/deposit/sv-ext',
    });
    mockServerExtensions.push({
      id: 'pmc',
      getOperatedSites: () => ['pmc'],
      submitToSite,
    });
    findUniqueSite.mockResolvedValue({
      id: 'site-pmc',
      name: 'pmc',
      title: 'PMC',
      private: true,
      restricted: false,
      external: true,
      domains: [],
      submissionKinds: [{ id: 'kind-1', default: true }],
      collections: [
        {
          id: 'collection-1',
          default: true,
          open: true,
          kindsInCollection: [{ kind: { id: 'kind-1', default: true } }],
        },
      ],
    });
    userHasScope.mockImplementation((_user, scope, siteName) => {
      if (scope === 'app:works:submit-to-site') return true;
      return scope === 'site:submissions:create' && siteName === 'pmc';
    });

    const response = await action({
      request: createSubmitToSiteRequest('pmc', 'wv-1'),
      params: { workId: 'work-1' },
    } as never);

    expect(response).toMatchObject({
      success: true,
      intent: 'submit-to-site',
      siteName: 'pmc',
      submissionVersionId: 'sv-ext',
      redirectPath: '/app/works/work-1/site/pmc/deposit/sv-ext',
    });
    expect(submitToSite).toHaveBeenCalledWith(
      expect.objectContaining({
        workId: 'work-1',
        workVersionId: 'wv-1',
        siteName: 'pmc',
      }),
    );
    // The advisory lock is acquired inside the transaction before the extension
    // handler runs, so concurrent delegated submits serialize.
    const lockSql = executeRaw.mock.calls[0][0] as { values: unknown[] };
    expect(lockSql.values).toContain('work-site-submit:work-1:site-pmc');
    expect(executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      submitToSite.mock.invocationCallOrder[0],
    );
    expect(createReturningVersion).not.toHaveBeenCalled();
    expect(createSubmissionVersion).not.toHaveBeenCalled();
  });

  it('fails when an extension submit handler rejects without falling back to the central route', async () => {
    mockServerExtensions.push({
      id: 'pmc',
      getOperatedSites: () => ['pmc'],
      submitToSite: vi.fn().mockRejectedValue(new Error('PMC deposit service unavailable')),
    });
    findUniqueSite.mockResolvedValue({
      id: 'site-pmc',
      name: 'pmc',
      title: 'PMC',
      private: true,
      restricted: false,
      external: true,
      domains: [],
      submissionKinds: [{ id: 'kind-1', default: true }],
      collections: [
        {
          id: 'collection-1',
          default: true,
          open: true,
          kindsInCollection: [{ kind: { id: 'kind-1', default: true } }],
        },
      ],
    });
    userHasScope.mockImplementation((_user, scope, siteName) => {
      if (scope === 'app:works:submit-to-site') return true;
      return scope === 'site:submissions:create' && siteName === 'pmc';
    });

    const response = await action({
      request: createSubmitToSiteRequest('pmc', 'wv-1'),
      params: { workId: 'work-1' },
    } as never);
    const status = 'init' in response ? response.init?.status : 200;
    const body = 'data' in response ? response.data : response;

    expect(status).toBe(500);
    expect(body).toMatchObject({
      success: false,
      intent: 'submit-to-site',
      error: 'PMC deposit service unavailable',
    });
    expect(createReturningVersion).not.toHaveBeenCalled();
    expect(createSubmissionVersion).not.toHaveBeenCalled();
  });

  it('fails when an extension submit handler returns an error without falling back to the central route', async () => {
    mockServerExtensions.push({
      id: 'pmc',
      getOperatedSites: () => ['pmc'],
      submitToSite: vi.fn().mockResolvedValue({
        success: false,
        error: 'Extension submission failed',
      }),
    });
    findUniqueSite.mockResolvedValue({
      id: 'site-pmc',
      name: 'pmc',
      title: 'PMC',
      private: true,
      restricted: false,
      external: true,
      domains: [],
      submissionKinds: [{ id: 'kind-1', default: true }],
      collections: [
        {
          id: 'collection-1',
          default: true,
          open: true,
          kindsInCollection: [{ kind: { id: 'kind-1', default: true } }],
        },
      ],
    });
    userHasScope.mockImplementation((_user, scope, siteName) => {
      if (scope === 'app:works:submit-to-site') return true;
      return scope === 'site:submissions:create' && siteName === 'pmc';
    });

    const response = await action({
      request: createSubmitToSiteRequest('pmc', 'wv-1'),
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
    expect(createReturningVersion).not.toHaveBeenCalled();
    expect(createSubmissionVersion).not.toHaveBeenCalled();
  });

  it('uses the central route when an extension operates the site but declares no submit handler', async () => {
    mockServerExtensions.push({
      id: 'pmc',
      getOperatedSites: () => ['pmc'],
    });
    findUniqueSite.mockResolvedValue({
      id: 'site-pmc',
      name: 'pmc',
      title: 'PMC',
      private: true,
      restricted: false,
      external: true,
      domains: [],
      submissionKinds: [{ id: 'kind-1', default: true }],
      collections: [
        {
          id: 'collection-1',
          default: true,
          open: true,
          kindsInCollection: [{ kind: { id: 'kind-1', default: true } }],
        },
      ],
    });
    userHasScope.mockImplementation((_user, scope, siteName) => {
      if (scope === 'app:works:submit-to-site') return true;
      return scope === 'site:submissions:create' && siteName === 'pmc';
    });

    const response = await action({
      request: createSubmitToSiteRequest('pmc', 'wv-1'),
      params: { workId: 'work-1' },
    } as never);

    expect(response).toMatchObject({
      success: true,
      intent: 'submit-to-site',
      siteName: 'pmc',
      submissionVersionId: 'sv-1',
    });
    expect(createReturningVersion).toHaveBeenCalled();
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
