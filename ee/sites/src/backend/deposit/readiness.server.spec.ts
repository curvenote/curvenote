// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ prisma: { submission: { findFirst: vi.fn() } } }));
vi.mock('@curvenote/scms-server', () => ({ getPrismaClient: async () => server.prisma }));
const deposit = vi.hoisted(() => ({ assemble: vi.fn(), loadDepositAssembler: vi.fn() }));
vi.mock('./assemble.server.js', () => ({ loadDepositAssembler: deposit.loadDepositAssembler }));
const journal = vi.hoisted(() => ({ dbGetJournal: vi.fn() }));
vi.mock('../doi/journal.db.server.js', () => journal);

import { SIMPLE_PUBLIC_WORKFLOW } from '@curvenote/scms-core';
import type { Workflow } from '@curvenote/scms-core';
import { loadDoiReadiness } from './readiness.server.js';
import type { DepositIssue, DepositSummary } from './types.js';

const crossref = {
  host: 'https://crossref.example.com',
  depositorEmail: 'doi@curvenote.com',
  password: 'secret',
  prefix: '10.62329',
  role: 'curv',
  resourceUrlBase: 'https://doi.example.com',
};

const summary: DepositSummary = {
  contentType: 'PREPRINT',
  title: 'Published title',
  date: '2022-10-11',
  authors: [{ name: 'Steve Purves' }],
  hasAbstract: true,
  citationCount: 0,
};
const warn: DepositIssue = { severity: 'warning', code: 'missing_license', message: 'w' };
const block: DepositIssue = { severity: 'blocking', code: 'missing_title', message: 'b' };

const noKindAccess = { canEnableKind: false };
const kindAccess = { canEnableKind: true };

const doiService = { url: 'https://doi.example.com', token: 't' };

function ctxWith(crossrefConfig: object | undefined, doiServiceConfig: object | null = doiService) {
  return {
    site: { id: 'site-a' },
    $config: {
      api: { url: 'https://scms.example.com/v1' },
      app: {
        extensions: {
          sites: { crossref: crossrefConfig, doiService: doiServiceConfig ?? undefined },
        },
      },
    },
  } as any;
}

type RowOverrides = Partial<{ versions: unknown[]; doiConfig: unknown; kindType: string }>;

function row(overrides: RowOverrides = {}) {
  return {
    versions: overrides.versions ?? [
      { id: 'sv-2', status: 'PENDING' },
      { id: 'sv-1', status: 'PUBLISHED' },
    ],
    kind: {
      name: 'post',
      content: { title: 'Post' },
      doi_content_type: overrides.kindType ?? null,
    },
    site: {
      doiConfig:
        'doiConfig' in overrides ? overrides.doiConfig : { prefix: '10.99999', status: 'ACTIVE' },
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  server.prisma.submission.findFirst.mockResolvedValue(row());
  journal.dbGetJournal.mockResolvedValue(null);
  deposit.loadDepositAssembler.mockResolvedValue(deposit.assemble);
  deposit.assemble.mockReturnValue({
    ready: true,
    issues: [warn],
    doi: 'ignored',
    xml: '<x/>',
    target: { contentType: 'PREPRINT' },
    summary,
  });
});

describe('loadDoiReadiness', () => {
  it('reports not_configured without assembling when app.extensions.sites.crossref is missing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(
      await loadDoiReadiness(ctxWith(undefined), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess),
    ).toEqual({
      kind: 'not_configured',
    });
    expect(deposit.loadDepositAssembler).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('logs an invalid app.extensions.sites.crossref block and still reports not_configured', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ctx = ctxWith({ ...crossref, host: 'https://test.crossref.org' });
    expect(await loadDoiReadiness(ctx, 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess)).toEqual({
      kind: 'not_configured',
    });
    expect(error).toHaveBeenCalledWith(
      '[doi] DOI registration config is invalid',
      expect.stringContaining('allowTestHost'),
    );
    expect(deposit.loadDepositAssembler).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('is not_configured without the DOI service config, so no DOI is registered that cannot resolve', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ctx = ctxWith(crossref, null);
    expect(await loadDoiReadiness(ctx, 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess)).toEqual({
      kind: 'not_configured',
    });
    expect(deposit.loadDepositAssembler).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('logs a missing DOI service block when Crossref is set up', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await loadDoiReadiness(ctxWith(crossref, null), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess);
    expect(error).toHaveBeenCalledWith(
      '[doi] DOI registration config is invalid',
      expect.stringContaining('app.extensions.sites.doiService'),
    );
    error.mockRestore();
  });

  it('reports unsupported_workflow without loading the submission when the workflow has no PUBLISHED state', async () => {
    const { PENDING, PUBLISHED } = SIMPLE_PUBLIC_WORKFLOW.states;
    const workflow: Workflow = {
      ...SIMPLE_PUBLIC_WORKFLOW,
      states: { PENDING, ACCEPTED: { ...PUBLISHED, name: 'ACCEPTED' } },
    };
    expect(await loadDoiReadiness(ctxWith(crossref), 'sub-1', workflow, noKindAccess)).toEqual({
      kind: 'unsupported_workflow',
    });
    expect(server.prisma.submission.findFirst).not.toHaveBeenCalled();
  });

  it('reports not_published without assembling when no version is PUBLISHED', async () => {
    server.prisma.submission.findFirst.mockResolvedValue(
      row({ versions: [{ id: 'sv-2', status: 'PENDING' }] }),
    );
    expect(
      await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess),
    ).toEqual({
      kind: 'not_published',
    });
    expect(deposit.loadDepositAssembler).not.toHaveBeenCalled();
  });

  it('reports rejected without assembling when the latest version is REJECTED', async () => {
    server.prisma.submission.findFirst.mockResolvedValue(
      row({ versions: [{ id: 'sv-1', status: 'REJECTED' }] }),
    );
    expect(
      await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess),
    ).toEqual({
      kind: 'rejected',
    });
    expect(deposit.loadDepositAssembler).not.toHaveBeenCalled();
  });

  it('reports not_published when a pending version follows a rejected one', async () => {
    server.prisma.submission.findFirst.mockResolvedValue(
      row({
        versions: [
          { id: 'sv-2', status: 'PENDING' },
          { id: 'sv-1', status: 'REJECTED' },
        ],
      }),
    );
    expect(
      await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess),
    ).toEqual({
      kind: 'not_published',
    });
  });

  it('only looks the submission up on the current site', async () => {
    server.prisma.submission.findFirst.mockResolvedValue(null);
    expect(
      await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess),
    ).toEqual({
      kind: 'not_published',
    });
    expect(server.prisma.submission.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'sub-1', site_id: 'site-a' } }),
    );
  });

  it('is ready with the summary and warnings of the latest published version', async () => {
    const readiness = await loadDoiReadiness(
      ctxWith(crossref),
      'sub-1',
      SIMPLE_PUBLIC_WORKFLOW,
      noKindAccess,
    );
    expect(readiness).toEqual({ kind: 'ready', prefix: '10.99999', warnings: [warn], summary });
    const [, versionId] = deposit.loadDepositAssembler.mock.calls[0];
    const [opts] = deposit.assemble.mock.calls[0];
    expect(versionId).toBe('sv-1');
    expect(opts.doi).toMatch(/^10\.99999\/[a-z0-9]+$/);
    expect(opts.depositorEmail).toBe('doi@curvenote.com');
    expect(opts.resourceUrlBase).toBe('https://doi.example.com');
  });

  it('is blocked with only the blocking issues when nothing was assembled', async () => {
    deposit.assemble.mockReturnValue({
      ready: false,
      issues: [block, warn],
      doi: 'ignored',
    });
    expect(
      await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess),
    ).toEqual({
      kind: 'blocked',
      issues: [block],
    });
  });

  it('falls back to the deployment prefix when the site has no DOI config', async () => {
    server.prisma.submission.findFirst.mockResolvedValue(row({ doiConfig: null }));
    await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess);
    const [opts] = deposit.assemble.mock.calls[0];
    expect(opts.doi).toMatch(/^10\.62329\//);
  });

  it('generates a fresh DOI and batch id on every check', async () => {
    await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess);
    await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess);
    const [first] = deposit.assemble.mock.calls[0];
    const [second] = deposit.assemble.mock.calls[1];
    expect(first.doi).not.toBe(second.doi);
    expect(first.batchId).not.toBe(second.batchId);
  });

  it('resolves to unavailable instead of rejecting when the check throws', async () => {
    deposit.loadDepositAssembler.mockRejectedValue(new Error('CDN down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(
      await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess),
    ).toEqual({
      kind: 'unavailable',
    });
  });

  it('logs the HTTP status when the check throws a Response', async () => {
    deposit.loadDepositAssembler.mockRejectedValue(
      new Response(null, { status: 404, statusText: 'Article was not found' }),
    );
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess);
    expect(log).toHaveBeenCalledWith(
      '[doi] readiness check failed',
      'sub-1',
      '404 Article was not found',
    );
  });

  describe('when the kind has no DOI content type', () => {
    const notEligible: DepositIssue = {
      severity: 'blocking',
      code: 'kind_not_eligible',
      message: 'k',
    };
    const siteNotActive: DepositIssue = {
      severity: 'blocking',
      code: 'site_not_active',
      message: 's',
    };
    const ready = (contentType: string) => ({
      ready: true,
      issues: [],
      doi: 'ignored',
      xml: '<x/>',
      target: { contentType },
      summary: { ...summary, contentType },
    });

    function blockedBy(...issues: DepositIssue[]) {
      deposit.assemble.mockImplementation((opts) =>
        opts.contentType ? ready(opts.contentType) : { ready: false, issues, doi: 'ignored' },
      );
    }

    it('offers Preprint, ready, to an admin on a site without a journal', async () => {
      blockedBy(notEligible);
      const readiness = await loadDoiReadiness(
        ctxWith(crossref),
        'sub-1',
        SIMPLE_PUBLIC_WORKFLOW,
        kindAccess,
      );
      expect(readiness).toEqual({
        kind: 'enable_kind',
        kindTitle: 'Post',
        options: [
          {
            contentType: 'PREPRINT',
            readiness: {
              kind: 'ready',
              prefix: '10.99999',
              warnings: [],
              summary: { ...summary, contentType: 'PREPRINT' },
            },
          },
        ],
      });
    });

    it('loads the source once for the check and every type it offers', async () => {
      journal.dbGetJournal.mockResolvedValue({ title: 'J' });
      blockedBy(notEligible);
      await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, kindAccess);
      expect(deposit.loadDepositAssembler).toHaveBeenCalledTimes(1);
      expect(deposit.assemble.mock.calls.map(([opts]) => opts.contentType)).toEqual([
        'PREPRINT',
        'JOURNAL_ARTICLE',
      ]);
    });

    it('offers Preprint then Journal Article when the site has a journal', async () => {
      journal.dbGetJournal.mockResolvedValue({ title: 'J' });
      blockedBy(notEligible);
      const readiness = await loadDoiReadiness(
        ctxWith(crossref),
        'sub-1',
        SIMPLE_PUBLIC_WORKFLOW,
        kindAccess,
      );
      expect(
        readiness.kind === 'enable_kind' && readiness.options.map((o) => o.contentType),
      ).toEqual(['PREPRINT', 'JOURNAL_ARTICLE']);
    });

    it('marks an option blocked when its own assemble is blocked', async () => {
      journal.dbGetJournal.mockResolvedValue({ title: 'J' });
      deposit.assemble.mockImplementation((opts) => {
        if (opts.contentType === 'JOURNAL_ARTICLE') {
          return { ready: false, issues: [block, warn], doi: 'ignored' };
        }
        return opts.contentType
          ? ready(opts.contentType)
          : { ready: false, issues: [notEligible], doi: 'ignored' };
      });
      const readiness = await loadDoiReadiness(
        ctxWith(crossref),
        'sub-1',
        SIMPLE_PUBLIC_WORKFLOW,
        kindAccess,
      );
      expect(readiness.kind === 'enable_kind' && readiness.options[1]).toEqual({
        contentType: 'JOURNAL_ARTICLE',
        readiness: { kind: 'blocked', issues: [block] },
      });
    });

    it('stays blocked for someone who cannot turn DOIs on', async () => {
      blockedBy(notEligible);
      expect(
        await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, noKindAccess),
      ).toEqual({ kind: 'blocked', issues: [notEligible] });
    });

    it('stays blocked when the site is not active either', async () => {
      server.prisma.submission.findFirst.mockResolvedValue(
        row({ doiConfig: { prefix: '10.99999', status: 'PENDING_ROLE' } }),
      );
      blockedBy(notEligible, siteNotActive);
      expect(
        await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, kindAccess),
      ).toEqual({ kind: 'blocked', issues: [notEligible, siteNotActive] });
    });

    it('stays blocked when the kind is eligible but something else blocks', async () => {
      server.prisma.submission.findFirst.mockResolvedValue(row({ kindType: 'PREPRINT' }));
      blockedBy(block);
      expect(
        await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW, kindAccess),
      ).toEqual({ kind: 'blocked', issues: [block] });
    });

    it('titles the kind with kindTitle, falling back to its name', async () => {
      server.prisma.submission.findFirst.mockResolvedValue({
        ...row(),
        kind: { name: 'post', content: {}, doi_content_type: null },
      });
      blockedBy(notEligible);
      const readiness = await loadDoiReadiness(
        ctxWith(crossref),
        'sub-1',
        SIMPLE_PUBLIC_WORKFLOW,
        kindAccess,
      );
      expect(readiness.kind === 'enable_kind' && readiness.kindTitle).toBe('post');
    });
  });
});
