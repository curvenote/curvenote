// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ prisma: { submission: { findFirst: vi.fn() } } }));
vi.mock('@curvenote/scms-server', () => ({ getPrismaClient: async () => server.prisma }));
const deposit = vi.hoisted(() => ({ assembleDeposit: vi.fn() }));
vi.mock('./assemble.server.js', () => deposit);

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

function row(overrides: Partial<{ versions: unknown[]; doiConfig: unknown }> = {}) {
  return {
    versions: overrides.versions ?? [
      { id: 'sv-2', status: 'PENDING' },
      { id: 'sv-1', status: 'PUBLISHED' },
    ],
    site: { doiConfig: 'doiConfig' in overrides ? overrides.doiConfig : { prefix: '10.99999' } },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  server.prisma.submission.findFirst.mockResolvedValue(row());
  deposit.assembleDeposit.mockResolvedValue({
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
    expect(await loadDoiReadiness(ctxWith(undefined), 'sub-1', SIMPLE_PUBLIC_WORKFLOW)).toEqual({
      kind: 'not_configured',
    });
    expect(deposit.assembleDeposit).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('logs an invalid app.extensions.sites.crossref block and still reports not_configured', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ctx = ctxWith({ ...crossref, host: 'https://test.crossref.org' });
    expect(await loadDoiReadiness(ctx, 'sub-1', SIMPLE_PUBLIC_WORKFLOW)).toEqual({
      kind: 'not_configured',
    });
    expect(error).toHaveBeenCalledWith(
      '[doi] DOI registration config is invalid',
      expect.stringContaining('allowTestHost'),
    );
    expect(deposit.assembleDeposit).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('is not_configured without the DOI service config, so no DOI is registered that cannot resolve', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ctx = ctxWith(crossref, null);
    expect(await loadDoiReadiness(ctx, 'sub-1', SIMPLE_PUBLIC_WORKFLOW)).toEqual({
      kind: 'not_configured',
    });
    expect(deposit.assembleDeposit).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('logs a missing DOI service block when Crossref is set up', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await loadDoiReadiness(ctxWith(crossref, null), 'sub-1', SIMPLE_PUBLIC_WORKFLOW);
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
    expect(await loadDoiReadiness(ctxWith(crossref), 'sub-1', workflow)).toEqual({
      kind: 'unsupported_workflow',
    });
    expect(server.prisma.submission.findFirst).not.toHaveBeenCalled();
  });

  it('reports not_published without assembling when no version is PUBLISHED', async () => {
    server.prisma.submission.findFirst.mockResolvedValue(
      row({ versions: [{ id: 'sv-2', status: 'PENDING' }] }),
    );
    expect(await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW)).toEqual({
      kind: 'not_published',
    });
    expect(deposit.assembleDeposit).not.toHaveBeenCalled();
  });

  it('reports rejected without assembling when the latest version is REJECTED', async () => {
    server.prisma.submission.findFirst.mockResolvedValue(
      row({ versions: [{ id: 'sv-1', status: 'REJECTED' }] }),
    );
    expect(await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW)).toEqual({
      kind: 'rejected',
    });
    expect(deposit.assembleDeposit).not.toHaveBeenCalled();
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
    expect(await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW)).toEqual({
      kind: 'not_published',
    });
  });

  it('only looks the submission up on the current site', async () => {
    server.prisma.submission.findFirst.mockResolvedValue(null);
    expect(await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW)).toEqual({
      kind: 'not_published',
    });
    expect(server.prisma.submission.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'sub-1', site_id: 'site-a' } }),
    );
  });

  it('is ready with the summary and warnings of the latest published version', async () => {
    const readiness = await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW);
    expect(readiness).toEqual({ kind: 'ready', prefix: '10.99999', warnings: [warn], summary });
    const [, versionId, opts] = deposit.assembleDeposit.mock.calls[0];
    expect(versionId).toBe('sv-1');
    expect(opts.doi).toMatch(/^10\.99999\/[a-z0-9]+$/);
    expect(opts.depositorEmail).toBe('doi@curvenote.com');
    expect(opts.resourceUrlBase).toBe('https://doi.example.com');
  });

  it('is blocked with only the blocking issues when nothing was assembled', async () => {
    deposit.assembleDeposit.mockResolvedValue({
      ready: false,
      issues: [block, warn],
      doi: 'ignored',
    });
    expect(await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW)).toEqual({
      kind: 'blocked',
      issues: [block],
    });
  });

  it('falls back to the deployment prefix when the site has no DOI config', async () => {
    server.prisma.submission.findFirst.mockResolvedValue(row({ doiConfig: null }));
    await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW);
    const [, , opts] = deposit.assembleDeposit.mock.calls[0];
    expect(opts.doi).toMatch(/^10\.62329\//);
  });

  it('generates a fresh DOI and batch id on every check', async () => {
    await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW);
    await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW);
    const [, , first] = deposit.assembleDeposit.mock.calls[0];
    const [, , second] = deposit.assembleDeposit.mock.calls[1];
    expect(first.doi).not.toBe(second.doi);
    expect(first.batchId).not.toBe(second.batchId);
  });

  it('resolves to unavailable instead of rejecting when the check throws', async () => {
    deposit.assembleDeposit.mockRejectedValue(new Error('CDN down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await loadDoiReadiness(ctxWith(crossref), 'sub-1', SIMPLE_PUBLIC_WORKFLOW)).toEqual({
      kind: 'unavailable',
    });
  });
});
