/* eslint-disable import/no-extraneous-dependencies */
/**
 * GET /build/:jobId: the build page shows a job's full report, site and submission
 * preview only to a caller who may read the job; anyone else gets its status and nothing more.
 *
 * The wrapper is mocked with a plain context object and `jobs.canReadJob` with a stand-in, so these
 * tests prove the loader's wiring: what it returns for each answer, and that it signs no preview
 * token and reads no submission version for a caller who may not read the job. Who may read a job
 * is proven with real tokens through the real `withContext` in
 * packages/scms-server/tests/jobs/jobAccess.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import { error404 } from '@curvenote/scms-core';

type Row = Record<string, any>;

const withContext = vi.fn();
const jobsGet = vi.fn();
const dbGetJobForAccess = vi.fn();
const canReadJob = vi.fn();
const sitesGet = vi.fn();
const sitesDbGetSite = vi.fn();
const findSubmissionVersion = vi.fn();
const getPrismaClient = vi.fn();
const createPreviewToken = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    withContext,
    getPrismaClient,
    createPreviewToken,
    signPrivateUrls: vi.fn(() => ({ thumbnail: 'https://cdn.test/thumbnail' })),
    sites: {
      ...actual.sites,
      get: sitesGet,
      dbGetSite: sitesDbGetSite,
      formatSiteDTO: vi.fn((_ctx: unknown, site: Row) => ({
        name: site.name,
        links: { html: `https://${site.name}.test` },
      })),
    },
    jobs: { ...actual.jobs, get: jobsGet, dbGetJobForAccess, canReadJob },
  };
});

const { loader } = await import('./build.$jobId');

const JOB_ID = 'job-1';
const OWNER = 'owner-1';
const SITE = 'test-site';

const JOB = {
  id: JOB_ID,
  job_type: 'CLI_CHECK',
  status: JobStatus.COMPLETED,
  date_created: '2026-11-13T00:00:00.000Z',
  date_modified: '2026-11-13T00:05:00.000Z',
  invoked_by_id: OWNER,
  payload: { journal: SITE, key: 'secret-key', source: { repo: 'github.com/a/b' } },
  results: { submissionVersionId: 'sv-1', checks: { report: [] }, signature: 'preview-sig' },
  messages: ['internal message'],
};

/** The job DTO `jobs.get` returns (no owner). */
function jobDto() {
  const { id, job_type, status, date_created, date_modified, payload, results, messages } = JOB;
  return {
    id,
    job_type,
    status,
    date_created,
    date_modified,
    payload,
    results,
    messages,
    links: { self: `http://localhost/v1/jobs/${JOB_ID}` },
  };
}

/** The job owner's own submission (they submitted it), on the test site. */
const submissionVersionRow = {
  id: 'sv-1',
  submission_id: 'sub-1',
  submitted_by_id: OWNER,
  status: 'PENDING',
  date_created: '2026-11-13T00:00:00.000Z',
  work_version_id: 'wv-1',
  submission: {
    id: 'sub-1',
    site_id: 'site-1',
    work_id: 'work-1',
    submitted_by_id: OWNER,
    kind: { name: 'Article' },
    site: { id: 'site-1', name: SITE },
  },
  work_version: {
    work_id: 'work-1',
    title: 'A title',
    description: 'A description',
    authors: ['A. Author'],
    doi: null,
    date: '2026-11-13',
    cdn: 'https://prv.cdn.test',
    cdn_key: 'key-1',
    work: { doi: null },
  },
};

/** Stand-in for the truth table: owner, or staff of the job's site (from the database). */
function fakeCanReadJob(ctx: Row, job: Row) {
  if (ctx.authorized?.handshake) return false;
  const user = ctx.user;
  if (!user || user.disabled || user.pending) return false;
  if (job.invoked_by_id && user.id === job.invoked_by_id) return true;
  if ((ctx.scopes ?? []).includes('system:admin')) return true;
  return (ctx.scopes ?? []).includes(`site:submissions:read:${SITE}`);
}

const noAuth = { user: false, handshake: false, curvenote: false, preview: false };

function ctxFor(request: Request, user?: Row, scopes: string[] = []) {
  return {
    request,
    user,
    scopes,
    authorized: { ...noAuth, user: !!user },
    claims: {},
    $config: {
      api: { previewIssuer: 'https://scms.test', previewSigningSecret: 'test-preview-secret' },
      app: {},
    },
    asApiUrl: (path: string) => `http://localhost/v1${path}`,
    asBaseUrl: (path: string) => `http://localhost${path}`,
  };
}

function args(jobId = JOB_ID, headers: Record<string, string> = {}) {
  return {
    params: { jobId },
    request: new Request(`http://localhost/build/${jobId}`, { headers }),
    context: {},
  } as any;
}

const STATUS_ONLY_KEYS = [
  'date_created',
  'date_modified',
  'id',
  'job_type',
  'messages',
  'payload',
  'results',
  'status',
];

async function expectStatusOnly(data: Row) {
  expect(data.job).toEqual({
    id: JOB_ID,
    job_type: 'CLI_CHECK',
    status: JobStatus.COMPLETED,
    date_created: JOB.date_created,
    date_modified: JOB.date_modified,
    payload: {},
    results: {},
    messages: [],
  });
  expect(Object.keys(data.job).sort()).toEqual(STATUS_ONLY_KEYS);
  expect(data.site).toBeUndefined();
  expect(data.submissionVersion).toBeUndefined();
  expect(data.canViewDetails).toBe(false);
  expect('scopes' in data).toBe(false);
  // Nothing about the submission is read, and no preview token is signed
  expect(createPreviewToken).not.toHaveBeenCalled();
  expect(findSubmissionVersion).not.toHaveBeenCalled();
  expect(sitesGet).not.toHaveBeenCalled();
}

describe('GET /build/:jobId', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    jobsGet.mockImplementation(async (_ctx, id: string) => {
      if (id !== JOB_ID) throw error404();
      return jobDto();
    });
    dbGetJobForAccess.mockImplementation(async (id: string) =>
      id === JOB_ID
        ? {
            id: JOB.id,
            job_type: JOB.job_type,
            invoked_by_id: JOB.invoked_by_id,
            payload: JOB.payload,
            status: JOB.status,
            date_created: JOB.date_created,
            date_modified: JOB.date_modified,
          }
        : null,
    );
    canReadJob.mockImplementation(async (ctx, job) => fakeCanReadJob(ctx, job));
    sitesGet.mockResolvedValue({ name: SITE, title: 'Test Site', links: {} });
    sitesDbGetSite.mockResolvedValue({
      name: SITE,
      title: 'Test Site',
      private: false,
      metadata: {},
    });
    findSubmissionVersion.mockResolvedValue(submissionVersionRow);
    getPrismaClient.mockResolvedValue({ submissionVersion: { findUnique: findSubmissionVersion } });
    createPreviewToken.mockReturnValue('signed-preview-token');
  });

  it('does not opt in to job handshakes (withContext called without allowJobHandshake)', async () => {
    const a = args();
    withContext.mockResolvedValue(ctxFor(a.request, { id: OWNER }));
    await loader(a);
    expect(withContext).toHaveBeenCalledOnce();
    const opts = withContext.mock.calls[0][1];
    expect(opts?.allowJobHandshake).toBeFalsy();
  });

  it('a job that does not exist is 404', async () => {
    const a = args('no-such-job');
    withContext.mockResolvedValue(ctxFor(a.request));
    await expect(loader(a)).rejects.toMatchObject({ status: 404 });
  });

  it('/build for anonymous returns status only (no payload, results, messages, site, submission or preview signature; no scopes key)', async () => {
    const a = args();
    withContext.mockResolvedValue(ctxFor(a.request));
    await expectStatusOnly((await loader(a)) as Row);
  });

  it('/build for another signed-in user returns status only', async () => {
    const a = args(JOB_ID, { Cookie: 'session=abc' });
    withContext.mockResolvedValue(ctxFor(a.request, { id: 'someone-else' }));
    await expectStatusOnly((await loader(a)) as Row);
  });

  it('/build for staff of another site returns status only', async () => {
    const a = args(JOB_ID, { Cookie: 'session=abc' });
    withContext.mockResolvedValue(
      ctxFor(a.request, { id: 'staff-elsewhere' }, ['site:submissions:read:other-site']),
    );
    await expectStatusOnly((await loader(a)) as Row);
  });

  describe('legitimate callers see the full report', () => {
    // The user rows carry the roles their scopes come from, as the real withContext loads them
    const readers: [string, Row, string[]][] = [
      ['the CLI user who owns the job (signed in)', { id: OWNER }, []],
      [
        'site staff who can read the site’s submissions (build links)',
        {
          id: 'staff',
          system_role: 'USER',
          site_roles: [{ site_id: 'site-1', role: 'MEMBER', site: { id: 'site-1', name: SITE } }],
          work_roles: [],
        },
        [`site:submissions:read:${SITE}`],
      ],
      [
        'a system admin',
        { id: 'admin', system_role: 'ADMIN', site_roles: [], work_roles: [] },
        ['system:admin'],
      ],
    ];

    it.each(readers)(
      '%s: payload, results, site and submission preview',
      async (_who, user, scopes) => {
        const a = args(JOB_ID, { Cookie: 'session=abc' });
        withContext.mockResolvedValue(ctxFor(a.request, user, scopes));
        const data = (await loader(a)) as Row;
        expect(data.job).toMatchObject({
          id: JOB_ID,
          payload: { journal: SITE, key: 'secret-key' },
          results: { submissionVersionId: 'sv-1' },
          messages: ['internal message'],
        });
        expect(data.site).toMatchObject({ name: SITE });
        expect(data.submissionVersion).toMatchObject({ id: 'sv-1' });
        expect(data.submissionVersion.links.preview).toContain('preview=signed-preview-token');
      },
    );

    it.each(readers)('%s: canViewDetails is true', async (_who, user, scopes) => {
      const a = args(JOB_ID, { Cookie: 'session=abc' });
      withContext.mockResolvedValue(ctxFor(a.request, user, scopes));
      const data = (await loader(a)) as Row;
      expect(data.canViewDetails).toBe(true);
    });
  });

  it.each([
    ['anonymous', undefined],
    ['another signed-in user', { id: 'someone-else' }],
  ])(
    'the status-only page for %s is built from the access row; jobs.get (the DTO, its signature) is never called',
    async (_who, user) => {
      const a = args(JOB_ID, { Cookie: 'session=abc' });
      withContext.mockResolvedValue(ctxFor(a.request, user));
      await expectStatusOnly((await loader(a)) as Row);
      expect(dbGetJobForAccess).toHaveBeenCalledWith(JOB_ID);
      expect(jobsGet).not.toHaveBeenCalled();
    },
  );

  it('a job that does not exist is 404 without building a DTO', async () => {
    const a = args('no-such-job');
    withContext.mockResolvedValue(ctxFor(a.request, { id: OWNER }));
    await expect(loader(a)).rejects.toMatchObject({ status: 404 });
    expect(jobsGet).not.toHaveBeenCalled();
  });

  it('the loader data carries no scopes key for any caller', async () => {
    const a = args(JOB_ID, { Cookie: 'session=abc' });
    withContext.mockResolvedValue(ctxFor(a.request, { id: OWNER }, ['some:scope']));
    const data = (await loader(a)) as Row;
    expect('scopes' in data).toBe(false);
  });
});

/**
 * `/build` signs a preview link, and shows a submission version's title, authors, `cdn_key` and
 * signed thumbnail, only for the version whose `SubmissionVersion.job_id` is the job. That link is
 * checked when it is written (only the job's owner may write it, and only for a CLI-tracked job:
 * `assertCanLinkJobToSubmissionVersion`), whereas `results.submissionVersionId` is whatever the
 * owner of a CLI_CHECK job PATCHed. `/build` shows a site only when the viewer may read it, never a
 * private site named by the caller-written `payload.site` / `payload.journal`, and a job's own
 * handshake gets no `/build` data in any guard mode.
 *
 * Wiring only, as above: `withContext` and `jobs.canReadJob` are stand-ins (the truth table, with
 * real tokens, is packages/scms-server/tests/jobs/jobAccess.test.ts; there a job's own
 * handshake reads its job). The database is a small fake that answers by the `where` it is given
 * (by `id` or by `job_id`) and records every lookup. The preview link carries a REAL preview token
 * minted by the repo's `createPreviewToken`; the tests decode it with `verifyPreviewToken`. What
 * `GET /v1/previews/:id` then accepts is proven with real tokens in
 * packages/scms-server/tests/previews/getPreview.test.ts.
 */
describe('GET /build/:jobId: preview tokens and what /build shows', () => {
  const PREVIEW_ISSUER = 'https://scms.test';
  const PREVIEW_SECRET = 'test-preview-secret';
  const PUBLIC_SITE = { id: 'site-1', name: SITE, title: 'Test Site', private: false };
  const PRIVATE_SITE = {
    id: 'site-p',
    name: 'private-site',
    title: 'Private Site Title',
    private: true,
  };
  const SITES = [PUBLIC_SITE, PRIVATE_SITE];

  type Version = Row & { id: string; job_id: string | null };
  const versions = new Map<string, Version>();
  const versionLookups: Row[] = [];
  let currentJob: Row;
  let actual: Record<string, any>;

  /**
   * A submission version as /build loads it. `submittedBy` is the user who submitted the
   * submission (`Submission.submitted_by_id`); `versionSubmittedBy` the user who added this version
   * (`SubmissionVersion.submitted_by_id`), the same unless a test says otherwise.
   */
  function versionRow(
    id: string,
    submissionId: string,
    site: Row,
    job_id: string | null,
    work: { title: string; authors: string[]; cdn_key: string },
    submittedBy: string = OWNER,
    versionSubmittedBy: string = submittedBy,
  ): Version {
    return {
      id,
      job_id,
      submission_id: submissionId,
      submitted_by_id: versionSubmittedBy,
      status: 'PENDING',
      date_created: '2026-11-13T00:00:00.000Z',
      work_version_id: `wv-${id}`,
      submission: {
        id: submissionId,
        site_id: site.id,
        work_id: `work-${submissionId}`,
        submitted_by_id: submittedBy,
        kind: { name: 'Article' },
        site: { ...site, submissionKinds: [], collections: [], domains: [], metadata: {} },
      },
      work_version: {
        work_id: `work-${submissionId}`,
        title: work.title,
        description: 'd',
        authors: work.authors,
        doi: null,
        date: '2026-11-13',
        cdn: 'https://prv.cdn.test',
        cdn_key: work.cdn_key,
        work: { doi: null },
      },
    };
  }

  /** Another user's submission version, on a private site; never linked to the job. */
  const VICTIM = {
    title: 'Victim Title',
    authors: ['Victim Author'],
    cdn_key: 'victim-cdn-key',
  };
  const OWN = { title: 'Own Title', authors: ['Own Author'], cdn_key: 'own-cdn-key' };
  const VICTIM_USER = 'victim-user';

  function matchVersion(where: Row | undefined) {
    if (!where || Object.keys(where).length === 0) return null;
    return (
      [...versions.values()].find((row) =>
        Object.entries(where).every(([key, value]) => row[key] === value),
      ) ?? null
    );
  }

  function prismaFake() {
    const lookup = async ({ where }: { where: Row }) => {
      versionLookups.push(where);
      return matchVersion(where);
    };
    return {
      submissionVersion: { findUnique: vi.fn(lookup), findFirst: vi.fn(lookup) },
      site: {
        findUnique: vi.fn(async ({ where }: { where: Row }) =>
          where?.name ? (SITES.find((s) => s.name === where.name) ?? null) : null,
        ),
        findFirst: vi.fn(async ({ where }: { where: Row }) =>
          where?.name ? (SITES.find((s) => s.name === where.name) ?? null) : null,
        ),
      },
    };
  }

  function setJob(job: Partial<Row>) {
    currentJob = {
      ...JOB,
      invoked_by_id: OWNER,
      payload: { site: SITE },
      results: { checks: { report: [{ id: 'check-1' }] } },
      ...job,
    };
  }

  function userRow(id: string, siteRoles: [Row, string][] = [], system_role = 'USER') {
    return {
      id,
      email: `${id}@scms.test`,
      display_name: id,
      system_role,
      disabled: false,
      pending: false,
      site_roles: siteRoles.map(([site, role]) => ({
        id: `sr-${id}-${site.id}`,
        user_id: id,
        site_id: site.id,
        role,
        site: { id: site.id, name: site.name, private: site.private },
      })),
      work_roles: [],
      linkedAccounts: [],
      roles: [],
    };
  }

  /** A signed-in viewer: a realistic user row, and `ctx.scopes` as the real context computes it. */
  function viewer(user: Row) {
    const a = args(JOB_ID, { Cookie: 'session=abc' });
    const scopes = [...actual.getUserScopesSet(user)];
    withContext.mockResolvedValue({ ...ctxFor(a.request, user, scopes), $user: user });
    return a;
  }

  /** Stand-in for the real canReadJob (see jobAccess.test.ts): own handshake; owner; admin; staff of the linked version's site. */
  function realishCanReadJob(ctx: Row, job: Row) {
    if (ctx.authorized?.handshake) return ctx.claims?.handshake?.jobId === job.id;
    const user = ctx.user;
    if (!user || user.disabled || user.pending) return false;
    if (job.invoked_by_id && user.id === job.invoked_by_id) return true;
    if ((ctx.scopes ?? []).includes('system:admin')) return true;
    const linked = [...versions.values()].find((v) => v.job_id === job.id);
    const siteName = linked?.submission.site.name;
    return !!siteName && (ctx.scopes ?? []).includes(`site:submissions:read:${siteName}`);
  }

  function decodePreview(link: string) {
    const url = new URL(link);
    const token = url.searchParams.get('preview');
    expect(token, 'the preview link carries ?preview=').toBeTruthy();
    return {
      path: url.pathname,
      claims: actual.verifyPreviewToken(token!, PREVIEW_ISSUER, PREVIEW_SECRET) as Row,
    };
  }

  function expectNothingOf(data: Row, what: { title: string; authors: string[]; cdn_key: string }) {
    const json = JSON.stringify(data);
    expect(json).not.toContain(what.title);
    for (const author of what.authors) expect(json).not.toContain(author);
    expect(json).not.toContain(what.cdn_key);
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    actual = await vi.importActual<Record<string, any>>('@curvenote/scms-server');
    versions.clear();
    versionLookups.length = 0;
    versions.set(
      'sv-victim',
      versionRow('sv-victim', 'sub-victim', PRIVATE_SITE, 'someone-elses-job', VICTIM, VICTIM_USER),
    );
    setJob({});
    getPrismaClient.mockImplementation(async () => prismaFake());
    // The real minting function: the link must carry a token the previews route will accept
    createPreviewToken.mockImplementation(actual.createPreviewToken);
    jobsGet.mockImplementation(async (_ctx, id: string) => {
      if (id !== currentJob.id) throw error404();
      // The DTO carries no owner
      const dto: Row = { ...currentJob, links: { self: `http://localhost/v1/jobs/${id}` } };
      delete dto.invoked_by_id;
      return dto;
    });
    dbGetJobForAccess.mockImplementation(async (id: string) =>
      id === currentJob.id
        ? {
            id: currentJob.id,
            job_type: currentJob.job_type,
            invoked_by_id: currentJob.invoked_by_id,
            payload: currentJob.payload,
            status: currentJob.status,
            date_created: currentJob.date_created,
            date_modified: currentJob.date_modified,
          }
        : null,
    );
    canReadJob.mockImplementation(async (ctx, job) => realishCanReadJob(ctx, job));
    const siteDto = (name: string) => {
      const site = SITES.find((s) => s.name === name);
      if (!site) throw error404();
      return { ...site, links: { html: `https://${name}.test` } };
    };
    sitesGet.mockImplementation(async (_ctx, name: string) => siteDto(name));
    sitesDbGetSite.mockImplementation(async (name: string) => {
      const site = SITES.find((s) => s.name === name);
      return site
        ? { ...site, metadata: {}, collections: [], submissionKinds: [], domains: [] }
        : null;
    });
  });

  describe('results.submissionVersionId that the job is not linked to', () => {
    it.each(['CLI_CHECK', 'CHECK', 'CONVERTER_TASK'])(
      '/build ignores results.submissionVersionId that is not linked to the job (owner of a %s job): no submission version, preview link, title, authors, cdn_key or thumbnail',
      async (job_type) => {
        setJob({ job_type, results: { submissionVersionId: 'sv-victim' } });
        const data = (await loader(viewer(userRow(OWNER)))) as Row;
        expect(data.canViewDetails).toBe(true);
        expect(data.submissionVersion).toBeUndefined();
        expectNothingOf(data, VICTIM);
        expect(JSON.stringify(data)).not.toContain('sub-victim');
        expect(createPreviewToken).not.toHaveBeenCalled();
        const { signPrivateUrls } = await import('@curvenote/scms-server');
        expect(signPrivateUrls).not.toHaveBeenCalled();
      },
    );

    it('/build does not even load the version named by results.submissionVersionId', async () => {
      setJob({ results: { submissionVersionId: 'sv-victim' } });
      await loader(viewer(userRow(OWNER)));
      expect(versionLookups.some((where) => where.id === 'sv-victim')).toBe(false);
    });

    it('with a version linked to the job, the linked one is shown and results.submissionVersionId is ignored', async () => {
      versions.set('sv-own', versionRow('sv-own', 'sub-own', PUBLIC_SITE, JOB_ID, OWN));
      setJob({ results: { submissionVersionId: 'sv-victim' } });
      const data = (await loader(viewer(userRow(OWNER)))) as Row;
      expect(data.submissionVersion).toMatchObject({ id: 'sv-own', submission_id: 'sub-own' });
      expectNothingOf(data, VICTIM);
      const { path, claims } = decodePreview(data.submissionVersion.links.preview);
      expect(path).toBe('/previews/sv-own');
      expect(claims).toMatchObject({
        aud: 'scms-preview',
        scope: 'submission',
        scopeId: 'sub-own',
      });
      expect(createPreviewToken).not.toHaveBeenCalledWith(
        'sub-victim',
        expect.anything(),
        expect.anything(),
      );
      expect(versionLookups.some((where) => where.id === 'sv-victim')).toBe(false);
    });

    it('the job GET’s results.submissionId is not used to sign anything on /build', async () => {
      setJob({
        job_type: 'CHECK',
        payload: { journal: SITE },
        results: { submissionId: 'sub-victim' },
      });
      const data = (await loader(viewer(userRow(OWNER)))) as Row;
      expect(data.submissionVersion).toBeUndefined();
      expect(createPreviewToken).not.toHaveBeenCalled();
    });
  });

  describe('legitimate callers still get the report and a working preview link', () => {
    it('the CLI user’s /build for their own completed CLI_CHECK job linked to their own submission shows its report and preview link', async () => {
      versions.set('sv-own', versionRow('sv-own', 'sub-own', PUBLIC_SITE, JOB_ID, OWN));
      setJob({
        job_type: 'CLI_CHECK',
        results: {
          checks: { report: [{ id: 'check-1' }] },
          submissionId: 'sub-own',
          submissionVersionId: 'sv-own',
        },
      });
      const data = (await loader(viewer(userRow(OWNER)))) as Row;
      expect(data.canViewDetails).toBe(true);
      expect(data.job.results).toMatchObject({ checks: { report: [{ id: 'check-1' }] } });
      expect(data.submissionVersion).toMatchObject({
        id: 'sv-own',
        work_version: { title: OWN.title, authors: OWN.authors, cdn_key: OWN.cdn_key },
        links: { thumbnail: expect.any(String) },
      });
      const { path, claims } = decodePreview(data.submissionVersion.links.preview);
      expect(path).toBe('/previews/sv-own');
      expect(claims).toMatchObject({
        aud: 'scms-preview',
        scope: 'submission',
        scopeId: 'sub-own',
      });
    });

    it('site staff viewing /build for a job on their site get the report and a preview link for that submission', async () => {
      versions.set('sv-own', versionRow('sv-own', 'sub-own', PUBLIC_SITE, JOB_ID, OWN));
      setJob({
        results: { checks: { report: [{ id: 'check-1' }] }, submissionVersionId: 'sv-own' },
      });
      const staff = userRow('staff', [[PUBLIC_SITE, 'MEMBER']]);
      const data = (await loader(viewer(staff))) as Row;
      expect(data.canViewDetails).toBe(true);
      expect(data.job.results).toMatchObject({ checks: { report: [{ id: 'check-1' }] } });
      expect(data.submissionVersion).toMatchObject({ id: 'sv-own' });
      const { claims } = decodePreview(data.submissionVersion.links.preview);
      expect(claims).toMatchObject({
        aud: 'scms-preview',
        scope: 'submission',
        scopeId: 'sub-own',
      });
    });

    it('the CHECK flow: a completed, server-created CHECK job linked to a submission version by job_id gives site staff a working preview link for that submission (the job DTO carries none)', async () => {
      versions.set('sv-own', versionRow('sv-own', 'sub-own', PUBLIC_SITE, JOB_ID, OWN));
      setJob({
        job_type: 'CHECK',
        invoked_by_id: null,
        payload: { journal: SITE },
        results: { submissionId: 'sub-own', checks: { report: [] } },
      });
      const staff = userRow('staff', [[PUBLIC_SITE, 'MEMBER']]);
      const data = (await loader(viewer(staff))) as Row;
      expect(data.submissionVersion).toMatchObject({ id: 'sv-own', submission_id: 'sub-own' });
      const { path, claims } = decodePreview(data.submissionVersion.links.preview);
      expect(path).toBe('/previews/sv-own');
      expect(claims).toMatchObject({
        aud: 'scms-preview',
        scope: 'submission',
        scopeId: 'sub-own',
      });
    });
  });

  describe('the site /build shows', () => {
    it.each(['site', 'journal'])(
      '/build does not return a private site named by payload.%s to a job owner who cannot read it',
      async (key) => {
        setJob({ payload: { [key]: PRIVATE_SITE.name } });
        const data = (await loader(viewer(userRow(OWNER)))) as Row;
        expect(data.canViewDetails).toBe(true);
        expect(data.site).toBeUndefined();
        expect(JSON.stringify(data)).not.toContain(PRIVATE_SITE.title);
      },
    );

    it('a submitter on the private site (no site:read) does not get it either', async () => {
      setJob({ payload: { site: PRIVATE_SITE.name } });
      const data = (await loader(viewer(userRow(OWNER, [[PRIVATE_SITE, 'SUBMITTER']])))) as Row;
      expect(data.site).toBeUndefined();
    });

    it('staff of the private site (site:read) viewing a job on it: the site is shown', async () => {
      versions.set('sv-p', versionRow('sv-p', 'sub-p', PRIVATE_SITE, JOB_ID, OWN));
      setJob({ payload: { site: PRIVATE_SITE.name } });
      const staff = userRow('staff', [[PRIVATE_SITE, 'MEMBER']]);
      const data = (await loader(viewer(staff))) as Row;
      expect(data.site).toMatchObject({ name: PRIVATE_SITE.name });
    });

    it('a public site named by the payload is shown to the job’s owner (anyone may read a public site’s DTO)', async () => {
      setJob({ payload: { site: SITE } });
      const data = (await loader(viewer(userRow(OWNER)))) as Row;
      expect(data.site).toMatchObject({ name: SITE });
    });
  });

  /**
   * A job's reader is not, for that, a reader of the submission its job is linked to. /build shows
   * the linked version, and signs a preview for its submission, only for a viewer who may read that
   * submission: who submitted it (`Submission.submitted_by_id`; the version's own submitter is not
   * enough), a user with read on its work, or `site:submissions:read` on its site (a system admin
   * passes).
   */
  describe('the linked version only for a viewer who may read its submission', () => {
    /** `versionRow` gives the submission the work `work-<submission id>`. */
    const SUBMISSION_WORK = 'work-sub-victim-public';
    const OTHER_WORK = 'work-of-another-submission';

    function expectReportWithoutVersion(data: Row) {
      expect(data.canViewDetails).toBe(true);
      // The job's own report, for a reader of the job
      expect(data.job.payload).toEqual(currentJob.payload);
      expect(data.job.results).toEqual(currentJob.results);
      expect(data.job.messages).toEqual(currentJob.messages);
      // Nothing of the submission
      expect(data.submissionVersion).toBeUndefined();
      expectNothingOf(data, VICTIM);
      expect(JSON.stringify(data)).not.toContain('sub-victim-public');
      expect(createPreviewToken).not.toHaveBeenCalled();
    }

    beforeEach(() => {
      // Another user's submission on the public site; the job owner added a version to it and
      // linked their own CLI_CHECK job (the version's submitter is the job owner)
      versions.set(
        'sv-added',
        versionRow(
          'sv-added',
          'sub-victim-public',
          PUBLIC_SITE,
          JOB_ID,
          VICTIM,
          VICTIM_USER,
          OWNER,
        ),
      );
      setJob({ job_type: 'CLI_CHECK', results: { checks: { report: [{ id: 'check-1' }] } } });
    });

    it('a site submitter whose own job is linked to a version of another user’s submission gets the report, but no version, title, authors, cdn_key, thumbnail or preview link', async () => {
      const submitter = userRow(OWNER, [[PUBLIC_SITE, 'SUBMITTER']]);
      const data = (await loader(viewer(submitter))) as Row;
      expectReportWithoutVersion(data);
      const { signPrivateUrls } = await import('@curvenote/scms-server');
      expect(signPrivateUrls).not.toHaveBeenCalled();
    });

    it('the version’s own submitter is not enough; the submission’s submitter is what counts', async () => {
      const data = (await loader(viewer(userRow(OWNER)))) as Row;
      expectReportWithoutVersion(data);
    });

    it('a job linked to a version on a private site that the job’s owner cannot read: no version', async () => {
      versions.delete('sv-added');
      versions.set(
        'sv-old',
        versionRow('sv-old', 'sub-victim-public', PRIVATE_SITE, JOB_ID, VICTIM, VICTIM_USER),
      );
      const data = (await loader(viewer(userRow(OWNER)))) as Row;
      expectReportWithoutVersion(data);
    });

    it('the user who submitted the submission sees the version and its preview link', async () => {
      setJob({ invoked_by_id: VICTIM_USER });
      const data = (await loader(viewer(userRow(VICTIM_USER)))) as Row;
      expect(data.submissionVersion).toMatchObject({ id: 'sv-added' });
      const { claims } = decodePreview(data.submissionVersion.links.preview);
      expect(claims).toMatchObject({ scope: 'submission', scopeId: 'sub-victim-public' });
    });

    it.each(['OWNER', 'CONTRIBUTOR', 'VIEWER'])(
      'a job owner with a %s role on the submission’s work sees the version and its preview link',
      async (role) => {
        const coauthor = {
          ...userRow(OWNER),
          work_roles: [{ id: 'wr-1', work_id: SUBMISSION_WORK, user_id: OWNER, role }],
        };
        const data = (await loader(viewer(coauthor))) as Row;
        expect(data.submissionVersion).toMatchObject({ id: 'sv-added' });
        const { claims } = decodePreview(data.submissionVersion.links.preview);
        expect(claims).toMatchObject({ scope: 'submission', scopeId: 'sub-victim-public' });
      },
    );

    it('a role on another work is not read on this one', async () => {
      const elsewhere = {
        ...userRow(OWNER),
        work_roles: [{ id: 'wr-1', work_id: OTHER_WORK, user_id: OWNER, role: 'OWNER' }],
      };
      const data = (await loader(viewer(elsewhere))) as Row;
      expectReportWithoutVersion(data);
    });

    it('site staff (site:submissions:read on the submission’s site) see the version', async () => {
      const staff = userRow('staff', [[PUBLIC_SITE, 'MEMBER']]);
      const data = (await loader(viewer(staff))) as Row;
      expect(data.submissionVersion).toMatchObject({ id: 'sv-added' });
      expect(data.submissionVersion.links.preview).toContain('preview=');
    });

    it('a system admin sees the version', async () => {
      const admin = userRow('admin', [], 'ADMIN');
      const data = (await loader(viewer(admin))) as Row;
      expect(data.submissionVersion).toMatchObject({ id: 'sv-added' });
      expect(data.submissionVersion.links.preview).toContain('preview=');
    });

    it('staff of another site who own the job get the report but no version', async () => {
      const elsewhere = userRow(OWNER, [[PRIVATE_SITE, 'ADMIN']]);
      const data = (await loader(viewer(elsewhere))) as Row;
      expectReportWithoutVersion(data);
    });

    // a session minted while the account was active stops elevating once the account
    // is inactive, however strong its roles — the viewer reads the job as anonymous
    it.each([
      ['disabled', { disabled: true }],
      ['pending', { pending: true }],
      ['ready for approval', { ready_for_approval: true }],
      ['pending and ready for approval', { pending: true, ready_for_approval: true }],
    ])(
      'the submission’s submitter, account %s, gets the report but no version',
      async (_name, flags) => {
        setJob({ invoked_by_id: VICTIM_USER });
        // canReadJob is a stand-in that already refuses inactive users; force it past that gate
        // so the test proves the version-elevation check itself
        canReadJob.mockImplementation(async () => true);
        const inactive = { ...userRow(VICTIM_USER), ...flags };
        const data = (await loader(viewer(inactive))) as Row;
        expectReportWithoutVersion(data);
      },
    );

    it.each([
      ['disabled', { disabled: true }],
      ['pending', { pending: true }],
      ['ready for approval', { ready_for_approval: true }],
    ])('site staff whose account is %s get the report but no version', async (_name, flags) => {
      canReadJob.mockImplementation(async () => true);
      const inactive = { ...userRow('staff', [[PUBLIC_SITE, 'MEMBER']]), ...flags };
      const data = (await loader(viewer(inactive))) as Row;
      expectReportWithoutVersion(data);
    });

    it('an active submitter still sees the version (control)', async () => {
      setJob({ invoked_by_id: VICTIM_USER });
      const data = (await loader(viewer(userRow(VICTIM_USER)))) as Row;
      expect(data.submissionVersion).toMatchObject({ id: 'sv-added' });
    });
  });

  describe('a job’s own handshake gets no /build data', () => {
    const SERVICE_ACCOUNT = userRow('sa-1', [], 'SYSTEM_SERVICE');

    /** What the real withContext gives /build (not opted in) for a job handshake under off and log. */
    function handshakeCtx(request: Request) {
      return {
        ...ctxFor(request, SERVICE_ACCOUNT, ['system:admin']),
        $user: SERVICE_ACCOUNT,
        authorized: { ...noAuth, user: true, handshake: true },
        claims: { handshake: { jobId: JOB_ID, audience: 'CLI_CHECK' } },
      };
    }

    it.each(['off', 'log'])(
      'a job’s own handshake gets no /build payload, results, site or preview (guard %s)',
      async () => {
        versions.set('sv-own', versionRow('sv-own', 'sub-own', PUBLIC_SITE, JOB_ID, OWN));
        setJob({ results: { submissionVersionId: 'sv-own', checks: { report: [] } } });
        const a = args(JOB_ID, { Authorization: 'Bearer job-handshake' });
        withContext.mockResolvedValue(handshakeCtx(a.request));
        // Under off and log the loader answers with the status-only page (it does not throw)
        const data = (await loader(a)) as Row;
        expect(data.job).toEqual({
          id: JOB_ID,
          job_type: currentJob.job_type,
          status: currentJob.status,
          date_created: currentJob.date_created,
          date_modified: currentJob.date_modified,
          payload: {},
          results: {},
          messages: [],
        });
        expect(Object.keys(data.job).sort()).toEqual(STATUS_ONLY_KEYS);
        expect(data.canViewDetails).toBe(false);
        expect(data.site).toBeUndefined();
        expect(data.submissionVersion).toBeUndefined();
        expect('scopes' in data).toBe(false);
        expect(jobsGet).not.toHaveBeenCalled();
        expect(createPreviewToken).not.toHaveBeenCalled();
        expect(sitesGet).not.toHaveBeenCalled();
        expect(versionLookups).toEqual([]);
      },
    );

    it('guard enforce: withContext refuses the handshake (401) before the loader reads anything', async () => {
      const a = args(JOB_ID, { Authorization: 'Bearer job-handshake' });
      withContext.mockRejectedValue(new Response(null, { status: 401 }));
      await expect(loader(a)).rejects.toMatchObject({ status: 401 });
      expect(dbGetJobForAccess).not.toHaveBeenCalled();
      expect(jobsGet).not.toHaveBeenCalled();
    });
  });
});
