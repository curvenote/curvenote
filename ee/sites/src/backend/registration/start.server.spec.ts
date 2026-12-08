// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  assembleDeposit: vi.fn(),
  writePrivateXml: vi.fn(),
  generateFreeDoi: vi.fn(),
  insertJobRow: vi.fn(),
  dispatchJob: vi.fn(),
  writeRegistrationActivity: vi.fn(),
  failDeposit: vi.fn(),
  failJob: vi.fn(),
  trackAttempted: vi.fn(),
  trackRefused: vi.fn(),
}));
vi.mock('../deposit/assemble.server.js', () => ({ assembleDeposit: mocks.assembleDeposit }));
vi.mock('../deposit/storage.server.js', () => ({
  writePrivateXml: mocks.writePrivateXml,
  depositXmlKey: (f: string) => `crossref/deposits/${f}`,
}));
vi.mock('./doi.server.js', () => ({ generateFreeDoi: mocks.generateFreeDoi }));
vi.mock('../jobs/schedule.server.js', () => ({
  insertJobRow: mocks.insertJobRow,
  dispatchJob: mocks.dispatchJob,
}));
vi.mock('./result.server.js', () => ({ failDeposit: mocks.failDeposit }));
vi.mock('./analytics.server.js', () => ({
  trackDoiAttempted: mocks.trackAttempted,
  trackDoiRefused: mocks.trackRefused,
}));
vi.mock('../jobs/handler.server.js', () => ({ fail: mocks.failJob }));
vi.mock('./activity.server.js', () => ({
  writeRegistrationActivity: mocks.writeRegistrationActivity,
}));

import { startRegistration } from './start.server.js';

const SITE = 'site-a';
const PREFIX = '10.9999';
const DOI = '10.9999/abcd1234';
const EM = { title: 'Elemental Microscopy', abbrevTitle: 'EM', doi: '10.9999/EM' };
const CONFIG = { analytics: { posthog: { projectToken: 'phc_test' } } };
const IN_PROGRESS = {
  ok: false,
  status: 409,
  code: 'in_progress',
  error: 'A registration is already in progress.',
};
const SITE_PRIVATE = {
  ok: false,
  status: 409,
  code: 'site_private',
  error:
    "This Site is private, so its submissions can't get DOIs: a DOI must open for every reader.",
};
const NOT_ACTIVE = {
  ok: false,
  status: 409,
  code: 'not_active',
  error: 'The site is not set up for DOI registration.',
};

/**
 * Builds the root Prisma double and a *distinct* `tx` object that shares the same model mocks, so
 * the helper-function arguments (`insertJobRow`, `writeRegistrationActivity`) can tell "the
 * transaction client" (correct) from "the root client" (a bug). `$transaction` always passes `tx`.
 */
function prisma() {
  const models = {
    submission: { findFirst: vi.fn(), findUnique: vi.fn() },
    siteDoiConfig: {
      findUnique: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    doiRegistration: {
      findUnique: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    doiDeposit: { create: vi.fn() },
    siteDoiContainer: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
  };
  const tx = { ...models };
  const p: any = { ...models, $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(tx)) };
  return { p, tx: tx as any };
}

const creds = {
  host: 'https://doi.crossref.org',
  depositorEmail: 'doi@curvenote.com',
  password: 'x',
  prefix: '10.62329',
  role: 'curv',
  resourceUrlBase: 'https://example.com/doi',
} as any;
const published = { id: 'sv-1', transition: null };
const submissionRow = (kind: object, versions: object[] = [{ transition: null }]) => ({
  kind,
  versions,
});
const doiConfig = ({ prefix = PREFIX, isPrivate = false } = {}) => ({
  prefix,
  status: 'ACTIVE',
  site: { private: isPrivate },
});

let p: any;
let tx: any;
beforeEach(() => {
  vi.clearAllMocks();
  ({ p, tx } = prisma());
  p.submission.findFirst.mockResolvedValue({
    id: 'sub-1',
    doi: null,
    kind: { doi_content_type: 'PREPRINT' },
    versions: [published],
  });
  p.submission.findUnique.mockResolvedValue(
    submissionRow({ name: 'Article', content: {}, doi_content_type: 'PREPRINT' }),
  );
  p.siteDoiConfig.findUnique.mockResolvedValue(doiConfig());
  p.doiRegistration.findUnique.mockResolvedValue(null);
  p.doiRegistration.create.mockResolvedValue({ id: 'reg-1' });
  mocks.generateFreeDoi.mockResolvedValue(DOI);
  mocks.assembleDeposit.mockResolvedValue({
    ready: true,
    xml: '<doi_batch/>',
    target: { contentType: 'PREPRINT' },
    summary: { authors: [] },
    issues: [],
    doi: DOI,
  });
  mocks.insertJobRow.mockResolvedValue({ jobId: 'job-1' });
});

const run = () =>
  startRegistration(
    { $config: CONFIG } as any,
    { prisma: p, creds },
    { siteId: SITE, submissionId: 'sub-1', userId: 'u1' },
  );

function expectNothingWritten() {
  expect(p.$transaction).not.toHaveBeenCalled();
  expect(mocks.writePrivateXml).not.toHaveBeenCalled();
  expect(mocks.dispatchJob).not.toHaveBeenCalled();
}

function expectNothingCreated() {
  expect(p.doiRegistration.create).not.toHaveBeenCalled();
  expect(p.doiRegistration.updateMany).not.toHaveBeenCalled();
  expect(mocks.insertJobRow).not.toHaveBeenCalled();
  expect(p.doiDeposit.create).not.toHaveBeenCalled();
  expect(mocks.writeRegistrationActivity).not.toHaveBeenCalled();
  expect(mocks.dispatchJob).not.toHaveBeenCalled();
}

function existing(status: string, doi = DOI, prefix = PREFIX, contentType = 'PREPRINT') {
  p.doiRegistration.findUnique.mockResolvedValueOnce({
    id: 'reg-1',
    status,
    doi,
    prefix,
    content_type: contentType,
  });
}

describe('startRegistration: reads', () => {
  it('only looks the submission up on the current site and its latest published version', async () => {
    p.submission.findFirst.mockResolvedValue(null);

    expect(await run()).toEqual({
      ok: false,
      status: 404,
      code: 'not_found',
      error: 'Submission not found.',
    });
    expect(p.submission.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sub-1', site_id: SITE },
        select: expect.objectContaining({
          versions: expect.objectContaining({
            where: { status: 'PUBLISHED' },
            orderBy: { date_created: 'desc' },
            select: { id: true, transition: true },
          }),
        }),
      }),
    );
    expect(mocks.assembleDeposit).not.toHaveBeenCalled();
    expectNothingWritten();
  });

  it('refuses with 409 when no version is published', async () => {
    p.submission.findFirst.mockResolvedValue({ id: 'sub-1', doi: null, versions: [] });

    expect(await run()).toEqual({
      ok: false,
      status: 409,
      code: 'not_published',
      error: 'Publish this submission to register a DOI.',
    });
    expect(mocks.assembleDeposit).not.toHaveBeenCalled();
    expectNothingWritten();
  });

  it('refuses with 409 while a published version is being unpublished', async () => {
    p.submission.findFirst.mockResolvedValue({
      id: 'sub-1',
      doi: null,
      versions: [published, { id: 'sv-0', transition: { name: 'unpublish' } }],
    });

    expect(await run()).toEqual({
      ok: false,
      status: 409,
      code: 'unpublish_in_progress',
      error: 'A version of this submission is being unpublished. Register a DOI once it finishes.',
    });
    expect(mocks.assembleDeposit).not.toHaveBeenCalled();
    expectNothingWritten();
  });

  it('refuses with 409 when the submission already has a DOI', async () => {
    p.submission.findFirst.mockResolvedValue({ id: 'sub-1', doi: '10.1/x', versions: [published] });

    expect(await run()).toEqual({
      ok: false,
      status: 409,
      code: 'has_doi',
      error: 'This submission already has a DOI.',
    });
    expect(mocks.assembleDeposit).not.toHaveBeenCalled();
    expectNothingWritten();
  });

  it('registers when only the work arrived with a DOI', async () => {
    p.submission.findFirst.mockResolvedValue({
      id: 'sub-1',
      doi: null,
      kind: { doi_content_type: 'PREPRINT' },
      versions: [{ ...published, work_version: { doi: '10.1/x', work: { doi: '10.1/y' } } }],
    });

    expect(await run()).toEqual({ ok: true, doi: DOI });
  });

  it.each([
    ['SUBMITTING', 'in_progress', 'A registration is already in progress.'],
    ['REGISTERED', 'has_doi', 'This submission already has a DOI.'],
  ])('refuses %s without bumping occ', async (status, code, error) => {
    existing(status);

    expect(await run()).toEqual({ ok: false, status: 409, code, error });
    expect(p.siteDoiConfig.updateMany).not.toHaveBeenCalled();
    expect(mocks.assembleDeposit).not.toHaveBeenCalled();
    expectNothingWritten();
  });

  it.each([[{ prefix: PREFIX, status: 'PENDING_ROLE' }], [null]])(
    'refuses when the site is not ACTIVE (%j)',
    async (site) => {
      p.siteDoiConfig.findUnique.mockResolvedValue(site);

      expect(await run()).toEqual(NOT_ACTIVE);
      expect(mocks.assembleDeposit).not.toHaveBeenCalled();
      expectNothingWritten();
    },
  );

  it('returns the blocking issues and writes nothing', async () => {
    const issues = [{ severity: 'blocking', code: 'no_title', message: 'Title is missing.' }];
    mocks.assembleDeposit.mockResolvedValue({ ready: false, issues, doi: DOI });

    expect(await run()).toEqual({
      ok: false,
      status: 400,
      code: 'deposit_not_ready',
      error: 'The deposit is not ready.',
      issues,
    });
    expectNothingWritten();
  });

  it('refuses while an author still needs a person or organization answer, and writes nothing', async () => {
    mocks.assembleDeposit.mockResolvedValue({
      ready: true,
      xml: '<doi_batch/>',
      target: { contentType: 'PREPRINT' },
      summary: {
        authors: [
          { name: 'Steve Purves', type: 'PERSON', decidedBy: 'orcid' },
          { name: 'n.orth', type: null, decidedBy: null },
          { name: 'n orth', type: 'ORGANIZATION', decidedBy: 'similar', savedAs: 'n.orth' },
        ],
      },
      issues: [],
      doi: DOI,
    });

    expect(await run()).toEqual({
      ok: false,
      status: 400,
      code: 'author_type_needed',
      error:
        'Choose whether each author is a person or an organization before registering: n.orth, n orth.',
    });
    expectNothingWritten();
  });
});

describe('startRegistration: write', () => {
  it('first start: assembles under the site prefix, stores the XML, creates SUBMITTING + PENDING + job + activity in one transaction, then dispatches', async () => {
    let dispatchedInsideTx: boolean | undefined;
    p.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
      const committed = await fn(tx);
      dispatchedInsideTx = mocks.dispatchJob.mock.calls.length > 0;
      return committed;
    });

    const result = await run();

    expect(result).toEqual({ ok: true, doi: DOI });
    const depositId = tx.doiDeposit.create.mock.calls[0][0].data.id;
    expect(depositId).toEqual(expect.any(String));
    const xmlPath = `crossref/deposits/${depositId}.xml`;

    // The site's own prefix, never deps.creds.prefix (Curvenote's global prefix).
    expect(mocks.generateFreeDoi).toHaveBeenCalledWith(p, PREFIX);
    expect(mocks.assembleDeposit).toHaveBeenCalledWith({ $config: CONFIG }, 'sv-1', {
      doi: DOI,
      batchId: depositId,
      depositorEmail: creds.depositorEmail,
      resourceUrlBase: creds.resourceUrlBase,
    });
    expect(mocks.writePrivateXml).toHaveBeenCalledWith(
      { $config: CONFIG },
      xmlPath,
      '<doi_batch/>',
    );
    expect(p.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.siteDoiConfig.updateMany).toHaveBeenCalledWith({
      where: { site_id: SITE, status: 'ACTIVE' },
      data: { occ: { increment: 1 } },
    });
    expect(tx.doiRegistration.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'SUBMITTING',
          doi: DOI,
          prefix: PREFIX,
          content_type: 'PREPRINT',
          submission_id: 'sub-1',
          site_id: SITE,
          created_by_id: 'u1',
        }),
      }),
    );
    expect(mocks.insertJobRow).toHaveBeenCalledWith(tx, {
      jobType: 'CROSSREF_DEPOSIT',
      payload: { depositId, siteId: SITE, attempt: 1 },
      invokedById: 'u1',
    });
    expect(mocks.insertJobRow.mock.calls[0][0]).not.toBe(p);
    expect(tx.doiDeposit.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          id: depositId,
          registration_id: 'reg-1',
          submission_version_id: 'sv-1',
          file_name: `${depositId}.xml`,
          doi_batch_id: depositId,
          xml_path: xmlPath,
          status: 'PENDING',
          job_id: 'job-1',
        }),
      }),
    );
    expect(mocks.writeRegistrationActivity).toHaveBeenCalledWith(tx, {
      type: 'DOI_REGISTRATION_STARTED',
      siteId: SITE,
      submissionId: 'sub-1',
      submissionVersionId: 'sv-1',
      userId: 'u1',
      data: { doi: DOI, depositId },
    });
    expect(mocks.writeRegistrationActivity.mock.calls[0][0]).not.toBe(p);
    expect(mocks.dispatchJob).toHaveBeenCalledWith('job-1', 'CROSSREF_DEPOSIT');
    // Dispatched only after the transaction callback resolved (i.e. after commit).
    expect(dispatchedInsideTx).toBe(false);
    expect(mocks.writeRegistrationActivity.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.dispatchJob.mock.invocationCallOrder[0],
    );
  });

  it('fails the attempt and the job when dispatch throws after the commit, so Retry is offered', async () => {
    mocks.dispatchJob.mockRejectedValueOnce(
      new Error('relation "_JobQueueDrainConfig" does not exist'),
    );
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await run()).toEqual({
      ok: false,
      status: 503,
      code: 'not_queued',
      error: 'The DOI registration could not be queued. Try again.',
    });
    const depositId = tx.doiDeposit.create.mock.calls[0][0].data.id;
    expect(mocks.failDeposit).toHaveBeenCalledWith(p, {
      deposit: {
        id: depositId,
        submission_version_id: 'sv-1',
        registration: {
          id: 'reg-1',
          doi: DOI,
          submission_id: 'sub-1',
          site_id: SITE,
        },
      },
      error: 'dispatch_failed',
      userId: 'u1',
      config: CONFIG,
    });
    expect(mocks.failJob).toHaveBeenCalledWith('job-1', expect.stringContaining('dispatch_failed'));
    error.mockRestore();
  });

  it('still answers 503 when failing the attempt after a dispatch error also throws', async () => {
    mocks.dispatchJob.mockRejectedValueOnce(new Error('queue down'));
    mocks.failDeposit.mockRejectedValueOnce(new Error('db down'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await run()).toMatchObject({ ok: false, status: 503 });
    error.mockRestore();
  });

  it('FAILED retry reuses its DOI and flips it to SUBMITTING', async () => {
    existing('FAILED');

    expect(await run()).toEqual({ ok: true, doi: DOI });
    expect(mocks.generateFreeDoi).not.toHaveBeenCalled();
    expect(tx.doiRegistration.updateMany).toHaveBeenCalledWith({
      where: { id: 'reg-1', doi: DOI, status: { in: ['FAILED', 'DRAFT'] } },
      data: expect.objectContaining({
        status: 'SUBMITTING',
        doi: DOI,
        prefix: PREFIX,
        content_type: 'PREPRINT',
      }),
    });
    expect(tx.doiRegistration.create).not.toHaveBeenCalled();
    expect(mocks.dispatchJob).toHaveBeenCalledWith('job-1', 'CROSSREF_DEPOSIT');
  });

  it('stores who started the attempt on the attempt', async () => {
    await run();

    expect(tx.doiDeposit.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ created_by_id: 'u1' }) }),
    );
  });

  it('a Retry by another admin stores that admin on the new attempt', async () => {
    existing('FAILED');

    await startRegistration(
      { $config: CONFIG } as any,
      { prisma: p, creds },
      { siteId: SITE, submissionId: 'sub-1', userId: 'u2' },
    );

    expect(tx.doiDeposit.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ created_by_id: 'u2' }) }),
    );
  });

  it('FAILED under an old prefix gets a new DOI and writes doi and prefix', async () => {
    existing('FAILED', '10.1111/old', '10.1111');

    expect(await run()).toEqual({ ok: true, doi: DOI });
    expect(mocks.generateFreeDoi).toHaveBeenCalledWith(p, PREFIX);
    expect(mocks.assembleDeposit).toHaveBeenCalledWith(
      { $config: CONFIG },
      'sv-1',
      expect.objectContaining({ doi: DOI }),
    );
    expect(tx.doiRegistration.updateMany).toHaveBeenCalledWith({
      where: { id: 'reg-1', doi: '10.1111/old', status: { in: ['FAILED', 'DRAFT'] } },
      data: expect.objectContaining({ status: 'SUBMITTING', doi: DOI, prefix: PREFIX }),
    });
    expect(tx.doiRegistration.create).not.toHaveBeenCalled();
  });

  it('FAILED as a Preprint, retried as a Journal Article, gets a new DOI', async () => {
    existing('FAILED', '10.9999/oldpre', PREFIX, 'PREPRINT');
    p.submission.findFirst.mockResolvedValue({
      id: 'sub-1',
      doi: null,
      kind: { doi_content_type: 'JOURNAL_ARTICLE' },
      versions: [published],
    });
    p.submission.findUnique.mockResolvedValue(
      submissionRow({ name: 'Article', content: {}, doi_content_type: 'JOURNAL_ARTICLE' }),
    );
    mocks.assembleDeposit.mockResolvedValue({
      ready: true,
      summary: { authors: [] },
      xml: '<doi_batch/>',
      target: { contentType: 'JOURNAL_ARTICLE', journal: EM },
      issues: [],
      doi: DOI,
    });

    expect(await run()).toEqual({ ok: true, doi: DOI });
    expect(mocks.generateFreeDoi).toHaveBeenCalledWith(p, PREFIX);
    expect(tx.doiRegistration.updateMany).toHaveBeenCalledWith({
      where: { id: 'reg-1', doi: '10.9999/oldpre', status: { in: ['FAILED', 'DRAFT'] } },
      data: expect.objectContaining({ doi: DOI, content_type: 'JOURNAL_ARTICLE' }),
    });
  });

  it('refuses when the Kind changed type after the retry kept its DOI', async () => {
    existing('FAILED', DOI, PREFIX, 'PREPRINT');
    p.submission.findUnique.mockResolvedValue(
      submissionRow({ name: 'Article', content: {}, doi_content_type: 'JOURNAL_ARTICLE' }),
    );
    mocks.assembleDeposit.mockResolvedValue({
      ready: true,
      summary: { authors: [] },
      xml: '<doi_batch/>',
      target: { contentType: 'JOURNAL_ARTICLE', journal: EM },
      issues: [],
      doi: DOI,
    });

    expect(await run()).toEqual({
      ok: false,
      status: 409,
      code: 'kind_changed',
      error: "The Submission Kind's DOI content type changed. Try again.",
    });
    expectNothingCreated();
  });

  it('FAILED retry that loses the race writes nothing else', async () => {
    existing('FAILED');
    tx.doiRegistration.updateMany.mockResolvedValue({ count: 0 });

    expect(await run()).toEqual(IN_PROGRESS);
    expect(mocks.insertJobRow).not.toHaveBeenCalled();
    expect(tx.doiDeposit.create).not.toHaveBeenCalled();
    expect(mocks.writeRegistrationActivity).not.toHaveBeenCalled();
    expect(mocks.dispatchJob).not.toHaveBeenCalled();
  });

  it('refuses when the site stops being ACTIVE before the write', async () => {
    tx.siteDoiConfig.updateMany.mockResolvedValue({ count: 0 });

    expect(await run()).toEqual(NOT_ACTIVE);
    expectNothingCreated();
  });

  it('refuses when the prefix changed between the read and the write', async () => {
    p.siteDoiConfig.findUnique
      .mockResolvedValueOnce(doiConfig())
      .mockResolvedValueOnce(doiConfig({ prefix: '10.2222' }));

    expect(await run()).toEqual({
      ok: false,
      status: 409,
      code: 'prefix_changed',
      error: "The site's DOI prefix changed. Try again.",
    });
    expectNothingCreated();
  });

  it('turns a unique violation into 409 when a registration now exists', async () => {
    tx.doiRegistration.create.mockRejectedValue({ code: 'P2002' });
    p.doiRegistration.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'reg-2' });

    expect(await run()).toEqual(IN_PROGRESS);
    expect(p.doiRegistration.findUnique).toHaveBeenLastCalledWith({
      where: { submission_id: 'sub-1' },
      select: { id: true },
    });
    expect(mocks.dispatchJob).not.toHaveBeenCalled();
  });

  it('rethrows a unique violation when no registration exists', async () => {
    const collision = { code: 'P2002' };
    tx.doiRegistration.create.mockRejectedValue(collision);
    p.doiRegistration.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(null);

    await expect(run()).rejects.toBe(collision);
    expect(p.doiRegistration.findUnique).toHaveBeenCalledTimes(2);
    expect(mocks.dispatchJob).not.toHaveBeenCalled();
  });
});

describe('startRegistration: unpublish started during assembly', () => {
  it('refuses when a published version started unpublishing after the first check', async () => {
    tx.submission.findUnique.mockResolvedValue(
      submissionRow({ name: 'Article', content: {}, doi_content_type: 'PREPRINT' }, [
        { transition: null },
        { transition: { name: 'unpublish' } },
      ]),
    );

    expect(await run()).toEqual({
      ok: false,
      status: 409,
      code: 'unpublish_in_progress',
      error: 'A version of this submission is being unpublished. Register a DOI once it finishes.',
    });
    expect(tx.submission.findUnique).toHaveBeenCalledWith({
      where: { id: 'sub-1' },
      select: expect.objectContaining({
        versions: { where: { status: 'PUBLISHED' }, select: { transition: true } },
      }),
    });
    expectNothingCreated();
    expect(mocks.dispatchJob).not.toHaveBeenCalled();
  });
});

describe('startRegistration: private Site', () => {
  it('refuses without assembling when the Site is private', async () => {
    p.siteDoiConfig.findUnique.mockResolvedValue(doiConfig({ isPrivate: true }));

    expect(await run()).toEqual(SITE_PRIVATE);
    expect(mocks.assembleDeposit).not.toHaveBeenCalled();
    expectNothingWritten();
  });

  it('refuses when the Site was made private after the first check', async () => {
    p.siteDoiConfig.findUnique
      .mockResolvedValueOnce(doiConfig())
      .mockResolvedValueOnce(doiConfig({ isPrivate: true }));

    expect(await run()).toEqual(SITE_PRIVATE);
    expect(p.$transaction).toHaveBeenCalled();
    expectNothingCreated();
  });
});

describe('startRegistration: kind eligibility', () => {
  const notEligible =
    'Submissions of kind "Blog" can\'t receive DOIs. A site admin can enable it in DOI Registration.';

  it('refuses when the kind stopped being eligible after the deposit was assembled', async () => {
    p.submission.findUnique.mockResolvedValue(
      submissionRow({ name: 'Blog', content: {}, doi_content_type: null }),
    );

    expect(await run()).toEqual({
      ok: false,
      status: 409,
      code: 'kind_not_eligible',
      error: notEligible,
    });
    expectNothingCreated();
  });

  it('refuses when the kind maps to another type than the assembled deposit', async () => {
    mocks.assembleDeposit.mockResolvedValue({
      ready: true,
      summary: { authors: [] },
      xml: '<doi_batch/>',
      target: { contentType: 'JOURNAL_ARTICLE', journal: EM },
      issues: [],
      doi: DOI,
    });

    expect(await run()).toEqual({
      ok: false,
      status: 409,
      code: 'kind_changed',
      error: "The Submission Kind's DOI content type changed. Try again.",
    });
    expectNothingCreated();
  });

  it('refuses without assembling when the kind no longer has the type the admin confirmed', async () => {
    const result = await startRegistration(
      { $config: CONFIG } as any,
      { prisma: p, creds },
      { siteId: SITE, submissionId: 'sub-1', userId: 'u1', contentType: 'JOURNAL_ARTICLE' },
    );

    expect(result).toEqual({
      ok: false,
      status: 409,
      code: 'kind_changed',
      error: "The Submission Kind's DOI content type changed. Try again.",
    });
    expect(mocks.assembleDeposit).not.toHaveBeenCalled();
    expectNothingWritten();
  });

  it('registers when the kind still has the type the admin reviewed', async () => {
    const result = await startRegistration(
      { $config: CONFIG } as any,
      { prisma: p, creds },
      { siteId: SITE, submissionId: 'sub-1', userId: 'u1', contentType: 'PREPRINT' },
    );

    expect(result).toEqual({ ok: true, doi: DOI });
  });

  it('refuses a DOI content type Curvenote does not have', async () => {
    p.submission.findUnique.mockResolvedValue(
      submissionRow({ name: 'Blog', content: {}, doi_content_type: 'DATASET' }),
    );

    expect(await run()).toEqual({
      ok: false,
      status: 409,
      code: 'kind_not_eligible',
      error: notEligible,
    });
    expectNothingCreated();
  });

  it('answers a Retry on an ineligible kind with the not-eligible issue, writing nothing', async () => {
    existing('FAILED');
    mocks.assembleDeposit.mockResolvedValue({
      ready: false,
      issues: [{ severity: 'blocking', code: 'kind_not_eligible', message: notEligible }],
      doi: DOI,
    });

    const result = await run();

    expect(result).toMatchObject({
      ok: false,
      status: 400,
      issues: [expect.objectContaining({ code: 'kind_not_eligible' })],
    });
    expectNothingWritten();
  });
});

describe('startRegistration: journal', () => {
  beforeEach(() => {
    p.submission.findFirst.mockResolvedValue({
      id: 'sub-1',
      doi: null,
      kind: { doi_content_type: 'JOURNAL_ARTICLE' },
      versions: [published],
    });
    p.submission.findUnique.mockResolvedValue(
      submissionRow({ name: 'Article', content: {}, doi_content_type: 'JOURNAL_ARTICLE' }),
    );
    mocks.assembleDeposit.mockResolvedValue({
      ready: true,
      summary: { authors: [] },
      xml: '<doi_batch/>',
      target: { contentType: 'JOURNAL_ARTICLE', journal: EM },
      issues: [],
      doi: DOI,
    });
  });

  it('holds the journal the XML was built from, matched on what Crossref compares', async () => {
    expect(await run()).toEqual({ ok: true, doi: DOI });
    expect(tx.siteDoiContainer.updateMany).toHaveBeenCalledWith({
      where: {
        site_id: SITE,
        type: 'JOURNAL',
        title: 'Elemental Microscopy',
        doi: '10.9999/EM',
        issn_electronic: null,
        issn_print: null,
      },
      data: { date_modified: expect.any(String) },
    });
  });

  it('holds a journal without DOI by its missing DOI', async () => {
    mocks.assembleDeposit.mockResolvedValue({
      ready: true,
      summary: { authors: [] },
      xml: '<doi_batch/>',
      target: {
        contentType: 'JOURNAL_ARTICLE',
        journal: { title: 'Coastal Ecology Letters', issnElectronic: '2768-4512' },
      },
      issues: [],
      doi: DOI,
    });
    expect(await run()).toEqual({ ok: true, doi: DOI });
    expect(tx.siteDoiContainer.updateMany.mock.calls[0][0].where).toMatchObject({
      doi: null,
      issn_electronic: '2768-4512',
    });
  });

  it('refuses when the journal changed after the XML was built', async () => {
    tx.siteDoiContainer.updateMany.mockResolvedValue({ count: 0 });

    expect(await run()).toEqual({
      ok: false,
      status: 409,
      code: 'journal_changed',
      error: 'The journal changed. Review the registration again.',
    });
    expectNothingCreated();
  });

  it('never touches the journal for a Preprint', async () => {
    p.submission.findUnique.mockResolvedValue(
      submissionRow({ name: 'Article', content: {}, doi_content_type: 'PREPRINT' }),
    );
    mocks.assembleDeposit.mockResolvedValue({
      ready: true,
      summary: { authors: [] },
      xml: '<doi_batch/>',
      target: { contentType: 'PREPRINT' },
      issues: [],
      doi: DOI,
    });
    await run();
    expect(tx.siteDoiContainer.updateMany).not.toHaveBeenCalled();
  });
});

describe('startRegistration: analytics', () => {
  it('reports an attempt once it is committed, before the job is dispatched', async () => {
    await run();

    const depositId = tx.doiDeposit.create.mock.calls[0][0].data.id;
    expect(mocks.trackAttempted).toHaveBeenCalledTimes(1);
    expect(mocks.trackAttempted).toHaveBeenCalledWith(p, CONFIG, { depositId, userId: 'u1' });
    expect(mocks.trackAttempted.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.dispatchJob.mock.invocationCallOrder[0],
    );
    expect(mocks.trackRefused).not.toHaveBeenCalled();
  });

  it('reports a refusal, with the coarse reason, and no attempt', async () => {
    existing('SUBMITTING');

    const result = await run();

    expect(result).toEqual(IN_PROGRESS);
    expect(mocks.trackRefused).toHaveBeenCalledTimes(1);
    expect(mocks.trackRefused).toHaveBeenCalledWith(p, CONFIG, {
      userId: 'u1',
      siteId: SITE,
      submissionId: 'sub-1',
      refusal: result,
    });
    expect(mocks.trackAttempted).not.toHaveBeenCalled();
  });

  it('reports blocking issues as a refusal', async () => {
    const issues = [{ severity: 'blocking', code: 'no_title', message: 'Title is missing.' }];
    mocks.assembleDeposit.mockResolvedValue({ ready: false, issues, doi: DOI });

    await run();

    expect(mocks.trackRefused).toHaveBeenCalledWith(
      p,
      CONFIG,
      expect.objectContaining({ refusal: expect.objectContaining({ code: 'deposit_not_ready' }) }),
    );
    expect(mocks.trackAttempted).not.toHaveBeenCalled();
  });

  it('does not call an attempt that could not be queued a refusal: it was reported as an attempt', async () => {
    mocks.dispatchJob.mockRejectedValueOnce(new Error('queue down'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(await run()).toMatchObject({ ok: false, code: 'not_queued' });

    expect(mocks.trackAttempted).toHaveBeenCalledTimes(1);
    expect(mocks.trackRefused).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
