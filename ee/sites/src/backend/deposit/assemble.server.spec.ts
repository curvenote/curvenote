// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lapalmaSource } from './fixtures/source.lapalma.js';
import { em000009Source } from './fixtures/source.em000009.js';
import type * as SourceServer from './source.server.js';

const source = vi.hoisted(() => ({ loadDepositSource: vi.fn() }));
vi.mock('./source.server.js', async (importOriginal) => {
  const actual = await importOriginal<typeof SourceServer>();
  return {
    DepositSourceError: actual.DepositSourceError,
    loadDepositSource: source.loadDepositSource,
  };
});

import { assembleDeposit, loadDepositAssembler } from './assemble.server.js';
import { DepositSourceError } from './source.server.js';

const opts = {
  doi: '10.62329/abcd1234',
  batchId: 'batch-1',
  depositorEmail: 'doi@curvenote.com',
  resourceUrlBase: 'https://doi.example.com',
  timestamp: 0,
};

describe('assembleDeposit', () => {
  it('produces posted_content XML for a complete source', async () => {
    source.loadDepositSource.mockResolvedValue(lapalmaSource());
    const result = await assembleDeposit({} as any, 'sv-lapalma', opts);
    expect(result.issues).toEqual([]);
    expect(result.doi).toBe('10.62329/abcd1234');
    expect(result.xml).toContain('<doi_batch_id>batch-1</doi_batch_id>');
    expect(result.xml).toContain('<registrant>Curvenote Inc.</registrant>');
    expect(result.xml).toContain('<posted_content>');
    expect(result.ready).toBe(true);
    expect(result.target).toEqual({ contentType: 'PREPRINT' });
    expect(result.xml).toContain(
      '<resource content_version="vor">https://doi.example.com/10.62329/abcd1234</resource>',
    );
    expect(result.summary?.title).toBe('La Palma Seismicity 2021');
    expect(result.xml).toMatch(
      /<\/posted_date>\s*<institution>\s*<institution_name>Volcano Lab<\/institution_name>\s*<\/institution>/,
    );
  });

  it('deposits a Journal Article inside its journal', async () => {
    source.loadDepositSource.mockResolvedValue(em000009Source());
    const result = await assembleDeposit({} as any, 'sv-em000009', {
      ...opts,
      doi: '10.69761/abcd1234',
    });
    expect(result.target).toMatchObject({
      contentType: 'JOURNAL_ARTICLE',
      journal: { title: 'Elemental Microscopy', doi: '10.69761/EM' },
    });
    expect(result.xml).toContain(
      '<journal><journal_metadata><full_title>Elemental Microscopy</full_title>',
    );
    expect(result.xml).toContain(
      '<doi_data><doi>10.69761/EM</doi><resource content_version="vor">https://www.elementalmicroscopy.org</resource></doi_data>',
    );
    expect(result.xml).toContain('<journal_article>');
    expect(result.xml).toContain(
      '<resource content_version="vor">https://doi.example.com/10.69761/abcd1234</resource>',
    );
    expect(result.xml).not.toContain('<posted_content>');
    expect(result.xml).not.toContain('<institution_name>Elemental Microscopy</institution_name>');
    expect(result.summary?.journal).toEqual({ title: 'Elemental Microscopy', doi: '10.69761/EM' });
  });

  it('still produces XML when only warnings are raised', async () => {
    source.loadDepositSource.mockResolvedValue(
      lapalmaSource({
        abstractMdast: undefined,
        frontmatter: {
          ...lapalmaSource().frontmatter,
          license: { content: { id: 'proprietary', CC: false } },
        },
      }),
    );
    const result = await assembleDeposit({} as any, 'sv-lapalma', opts);
    expect(result.xml).toBeDefined();
    expect(result.xml).toContain('<posted_content>');
    expect(result.issues.map((i) => i.code)).toEqual(['missing_abstract', 'license_without_url']);
  });

  it('returns issues and no xml when the mapper blocks', async () => {
    source.loadDepositSource.mockResolvedValue(lapalmaSource({ frontmatter: { authors: [] } }));
    const result = await assembleDeposit({} as any, 'sv-lapalma', opts);
    expect(result.ready).toBe(false);
    expect(result.xml).toBeUndefined();
    expect(result.summary).toBeUndefined();
    expect(result.issues.map((i) => i.code)).toContain('missing_title');
  });

  it('reports a not_found loader failure as a blocking issue instead of throwing', async () => {
    source.loadDepositSource.mockRejectedValue(
      new DepositSourceError('not_found', 'Submission version sv-lapalma not found.'),
    );
    const result = await assembleDeposit({} as any, 'sv-lapalma', opts);
    expect(result.xml).toBeUndefined();
    expect(result.doi).toBe('10.62329/abcd1234');
    expect(result.issues).toEqual([
      {
        severity: 'blocking',
        code: 'not_found',
        message: 'Submission version sv-lapalma not found.',
      },
    ]);
  });

  it('reports a no_cdn loader failure as a blocking issue instead of throwing', async () => {
    source.loadDepositSource.mockRejectedValue(
      new DepositSourceError('no_cdn', 'The work version has no CDN content.'),
    );
    const result = await assembleDeposit({} as any, 'sv-lapalma', opts);
    expect(result.xml).toBeUndefined();
    expect(result.issues).toEqual([
      { severity: 'blocking', code: 'no_cdn', message: 'The work version has no CDN content.' },
    ]);
  });

  it('re-throws an error that is not a DepositSourceError', async () => {
    source.loadDepositSource.mockRejectedValue(new Error('boom'));
    await expect(assembleDeposit({} as any, 'sv-lapalma', opts)).rejects.toThrow('boom');
  });
  describe('loadDepositAssembler', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('loads the source once for every deposit it assembles', async () => {
      source.loadDepositSource.mockResolvedValue(lapalmaSource());
      const assemble = await loadDepositAssembler({} as any, 'sv-lapalma');
      const first = assemble(opts);
      const second = assemble({ ...opts, doi: '10.62329/efgh5678' });
      expect(source.loadDepositSource).toHaveBeenCalledTimes(1);
      expect(first.ready && second.ready).toBe(true);
      expect(second.doi).toBe('10.62329/efgh5678');
    });

    it('reports a loader failure on every deposit it assembles', async () => {
      source.loadDepositSource.mockRejectedValue(
        new DepositSourceError('no_cdn', 'The work version has no CDN content.'),
      );
      const assemble = await loadDepositAssembler({} as any, 'sv-lapalma');
      expect(assemble({ ...opts, contentType: 'PREPRINT' })).toEqual({
        ready: false,
        issues: [
          { severity: 'blocking', code: 'no_cdn', message: 'The work version has no CDN content.' },
        ],
        doi: '10.62329/abcd1234',
      });
    });
  });

  describe('contentType override', () => {
    const postSource = () => ({
      ...lapalmaSource(),
      kind: { title: 'Post', doiContentType: null },
    });

    it('blocks a kind without a DOI content type', async () => {
      source.loadDepositSource.mockResolvedValue(postSource());
      const result = await assembleDeposit({} as any, 'sv-lapalma', opts);
      expect(result.ready).toBe(false);
      expect(result.issues.map((i) => i.code)).toContain('kind_not_eligible');
    });

    it('assembles the deposit as the given content type', async () => {
      source.loadDepositSource.mockResolvedValue(postSource());
      const result = await assembleDeposit({} as any, 'sv-lapalma', {
        ...opts,
        contentType: 'PREPRINT',
      });
      expect(result.ready).toBe(true);
      expect(result.summary?.contentType).toBe('PREPRINT');
    });

    it('blocks Journal Article when the site has no journal', async () => {
      source.loadDepositSource.mockResolvedValue(postSource());
      const result = await assembleDeposit({} as any, 'sv-lapalma', {
        ...opts,
        contentType: 'JOURNAL_ARTICLE',
      });
      expect(result.ready).toBe(false);
      expect(result.issues.map((i) => i.code)).toContain('journal_not_configured');
    });
  });
});
