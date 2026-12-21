// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cdn = vi.hoisted(() => ({
  getCdnLocation: vi.fn(),
  getCdnBaseUrl: vi.fn(),
  getConfig: vi.fn(),
  getPage: vi.fn(),
}));
vi.mock('@curvenote/cdn', () => cdn);
const server = vi.hoisted(() => ({ prisma: { submissionVersion: { findUnique: vi.fn() } } }));
vi.mock('@curvenote/scms-server', () => ({
  getPrismaClient: async () => server.prisma,
  getSignedCDNQuery: () => 'Signature=abc',
  createSiteRootUrl: (site: { domains: { default: boolean; hostname: string }[] }) => {
    const domain = site.domains.find((d) => d.default) ?? site.domains[0];
    return domain ? `https://${domain.hostname}` : undefined;
  },
}));

import { loadDepositSource } from './source.server.js';

const ctx = { privateCdnUrls: () => new Set(['https://prv.curvenote.example/']) } as any;

function row() {
  return {
    id: 'sv-1',
    date_published: '2022-10-12T00:00:00.000Z',
    work_version: {
      cdn: 'https://prv.curvenote.example/',
      cdn_key: 'abc.def',
      title: 'DB title',
      date: '2021-11-10',
      doi: null,
      metadata: {
        'frontmatter.myst': { title: 'Edited title', authors: [{ name: 'Edited Author' }] },
      },
      author_details: [],
      work: { doi: null },
    },
    submission: {
      id: 'sub-1',
      site_id: 'site-a',
      date_published: '2022-10-11T00:00:00.000Z',
      doi: null,
      kind: {
        name: 'Article',
        content: { title: 'Research Article' },
        doi_content_type: 'PREPRINT',
      },
      site: {
        name: 'volcano-lab',
        title: 'Volcano Lab',
        domains: [{ default: true, hostname: 'www.elementalmicroscopy.org' }],
        doiConfig: {
          status: 'ACTIVE',
          prefix: '10.62329',
          role: null,
          mode: 'CURVENOTE_PREFIX',
          prefix_owner: null,
        },
        doiContainer: {
          type: 'JOURNAL',
          title: 'Elemental Microscopy',
          abbrev_title: 'EM',
          doi: '10.62329/EM',
          issn_electronic: null,
          issn_print: '0317-8471',
        },
        doiAuthors: [
          { name: 'n.orth', normalized_name: 'north', type: 'ORGANIZATION' },
          { name: 'Old Value', normalized_name: 'oldvalue', type: 'COLLECTIVE' },
        ],
      },
    },
  };
}

const page = {
  frontmatter: { title: 'Page title', date: '2020-01-01', parts: {} },
  mdast: {
    type: 'root',
    children: [
      {
        type: 'block',
        data: { part: 'abstract' },
        children: [{ type: 'paragraph', children: [{ type: 'text', value: 'Abstract text' }] }],
      },
    ],
  },
  references: {
    cite: {
      order: ['a'],
      data: {
        a: { doi: '10.1/x', html: '', label: 'a', enumerator: '1' },
        b: { html: '', label: 'b', enumerator: '2' },
      },
    },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  cdn.getCdnLocation.mockResolvedValue({ cdn: 'https://prv.curvenote.example/', key: 'abc.def' });
  cdn.getCdnBaseUrl.mockResolvedValue('https://prv.curvenote.example/abc/def/');
  cdn.getConfig.mockResolvedValue({
    projects: [
      { title: 'Project title', license: { content: { CC: true, url: 'https://cc/by' } } },
    ],
  });
  cdn.getPage.mockResolvedValue(page);
});

describe('loadDepositSource', () => {
  it('merges DB, project and page and extracts abstract and citation DOIs', async () => {
    server.prisma.submissionVersion.findUnique.mockResolvedValue(row());
    const source = await loadDepositSource(ctx, 'sv-1');
    expect(source.frontmatter.title).toBe('Edited title');
    expect(source.frontmatter.license).toEqual({ content: { CC: true, url: 'https://cc/by' } });
    expect(source.dates).toEqual({
      submissionPublished: '2022-10-11T00:00:00.000Z',
      versionPublished: '2022-10-12T00:00:00.000Z',
      workVersion: '2021-11-10',
    });
    expect(source.abstractMdast?.type).toBe('root');
    expect((source.abstractMdast as any).children[0].data.part).toBe('abstract');
    expect(source.citations).toEqual({ a: '10.1/x' });
    expect(source.siteTitle).toBe('Volcano Lab');
    expect(source.doiConfig).toEqual({
      status: 'ACTIVE',
      prefix: '10.62329',
      role: null,
      mode: 'CURVENOTE_PREFIX',
      prefix_owner: null,
    });
    expect(source.kind).toEqual({ title: 'Research Article', doiContentType: 'PREPRINT' });
    expect(cdn.getConfig).toHaveBeenCalledWith({
      cdn: 'https://prv.curvenote.example/',
      key: 'abc.def',
      query: 'Signature=abc',
    });
    expect(cdn.getPage).toHaveBeenCalledWith(
      { cdn: 'https://prv.curvenote.example/', key: 'abc.def', query: 'Signature=abc' },
      { loadIndexPage: true },
    );
  });

  it('prefers a frontmatter part over the body block', async () => {
    server.prisma.submissionVersion.findUnique.mockResolvedValue(row());
    cdn.getPage.mockResolvedValue({
      ...page,
      frontmatter: {
        ...page.frontmatter,
        parts: { abstract: { mdast: { type: 'root', children: [] } } },
      },
    });
    const source = await loadDepositSource(ctx, 'sv-1');
    expect(source.abstractMdast).toEqual({ type: 'root', children: [] });
  });

  it('reads a DOI content type Curvenote does not have as not eligible', async () => {
    server.prisma.submissionVersion.findUnique.mockResolvedValue({
      ...row(),
      submission: {
        ...row().submission,
        kind: { name: 'Article', content: {}, doi_content_type: 'DATASET' },
      },
    });
    const source = await loadDepositSource(ctx, 'sv-1');
    expect(source.kind).toEqual({ title: 'Article', doiContentType: null });
  });

  it('keeps the CDN licence when metadata.license is a bare string', async () => {
    server.prisma.submissionVersion.findUnique.mockResolvedValue({
      ...row(),
      work_version: {
        ...row().work_version,
        metadata: { ...row().work_version.metadata, license: 'CC-BY' },
      },
    });
    const source = await loadDepositSource(ctx, 'sv-1');
    expect(source.frontmatter.license).toEqual({ content: { CC: true, url: 'https://cc/by' } });
  });

  it('overlays a deposit-shaped metadata.license over the CDN licence', async () => {
    const dbLicense = { content: { CC: true, url: 'https://cc/db-license' } };
    server.prisma.submissionVersion.findUnique.mockResolvedValue({
      ...row(),
      work_version: {
        ...row().work_version,
        metadata: { ...row().work_version.metadata, license: dbLicense },
      },
    });
    const source = await loadDepositSource(ctx, 'sv-1');
    expect(source.frontmatter.license).toEqual(dbLicense);
  });

  it('fails with not_found and no_cdn', async () => {
    server.prisma.submissionVersion.findUnique.mockResolvedValue(null);
    await expect(loadDepositSource(ctx, 'missing')).rejects.toMatchObject({ code: 'not_found' });
    server.prisma.submissionVersion.findUnique.mockResolvedValue({
      ...row(),
      work_version: { ...row().work_version, cdn: null },
    });
    await expect(loadDepositSource(ctx, 'sv-1')).rejects.toMatchObject({ code: 'no_cdn' });
  });

  it('fails with no_web_version when the CDN has no config.json for the version', async () => {
    server.prisma.submissionVersion.findUnique.mockResolvedValue(row());
    cdn.getConfig.mockRejectedValue(new Response(null, { status: 404 }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(loadDepositSource(ctx, 'sv-1')).rejects.toMatchObject({
      code: 'no_web_version',
    });
    expect(warn).toHaveBeenCalledWith(
      '[doi] no config.json on the CDN',
      'https://prv.curvenote.example/',
      'abc.def',
    );
    warn.mockRestore();
  });

  it('rethrows a config.json failure that is not a 404', async () => {
    server.prisma.submissionVersion.findUnique.mockResolvedValue(row());
    const outage = new Error('503 - Service Unavailable');
    cdn.getConfig.mockRejectedValue(outage);
    await expect(loadDepositSource(ctx, 'sv-1')).rejects.toBe(outage);
  });

  it('rethrows a 404 from the page, which also covers a CDN outage on the page JSON', async () => {
    server.prisma.submissionVersion.findUnique.mockResolvedValue(row());
    const missing = new Response(null, { status: 404 });
    cdn.getPage.mockRejectedValue(missing);
    await expect(loadDepositSource(ctx, 'sv-1')).rejects.toBe(missing);
  });

  it('reads the journal and the Site URL', async () => {
    server.prisma.submissionVersion.findUnique.mockResolvedValue(row());
    const source = await loadDepositSource(ctx, 'sv-1');
    expect(source.journal).toEqual({
      title: 'Elemental Microscopy',
      abbrevTitle: 'EM',
      doi: '10.62329/EM',
      issnElectronic: undefined,
      issnPrint: '0317-8471',
    });
    expect(source.siteUrl).toBe('https://www.elementalmicroscopy.org');
  });

  it("reads the Site's saved author types, skipping a type this build does not know", async () => {
    server.prisma.submissionVersion.findUnique.mockResolvedValue(row());
    const source = await loadDepositSource(ctx, 'sv-1');
    expect(source.savedAuthors).toEqual([
      { name: 'n.orth', normalizedName: 'north', type: 'ORGANIZATION' },
    ]);
  });

  it('has no journal and no Site URL when the Site has neither', async () => {
    const base = row();
    server.prisma.submissionVersion.findUnique.mockResolvedValue({
      ...base,
      submission: {
        ...base.submission,
        site: { ...base.submission.site, domains: [], doiContainer: null },
      },
    });
    const source = await loadDepositSource(ctx, 'sv-1');
    expect(source.journal).toBeNull();
    expect(source.siteUrl).toBeUndefined();
  });

  it('loads an empty title when the Site has none', async () => {
    const base = row();
    server.prisma.submissionVersion.findUnique.mockResolvedValue({
      ...base,
      submission: { ...base.submission, site: { ...base.submission.site, title: '' } },
    });
    const source = await loadDepositSource(ctx, 'sv-1');
    expect(source.siteTitle).toBe('');
  });
});
