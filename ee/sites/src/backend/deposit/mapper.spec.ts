// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
// eslint-disable-next-line import/no-extraneous-dependencies
import { toXml } from 'xast-util-to-xml';
import { publicationDateXml } from 'crossref-utils-sdk';
import { toDeposit } from './mapper.js';
import { lapalmaOptions, lapalmaSource } from './fixtures/source.lapalma.js';
import { em000009Source } from './fixtures/source.em000009.js';

function mapPreprint(...args: Parameters<typeof toDeposit>) {
  const mapped = toDeposit(...args);
  if (!mapped.ready) {
    return { ...mapped, preprint: undefined, summary: undefined };
  }
  if (mapped.body.contentType !== 'PREPRINT') {
    throw new Error(`Expected a Preprint, got ${mapped.body.contentType}`);
  }
  return { ...mapped, preprint: mapped.body.preprint };
}

describe('toDeposit', () => {
  it('blocks a kind that cannot receive DOIs, naming it', () => {
    const { preprint, issues } = mapPreprint(
      lapalmaSource({ kind: { title: 'Blog', doiContentType: null } }),
      lapalmaOptions,
    );
    expect(preprint).toBeUndefined();
    expect(issues).toContainEqual({
      severity: 'blocking',
      code: 'kind_not_eligible',
      message:
        'Submissions of kind "Blog" can\'t receive DOIs. A site admin can enable it in DOI Registration.',
    });
  });

  it('maps a complete source with no issues', () => {
    const { preprint, batch, issues } = mapPreprint(lapalmaSource(), lapalmaOptions);
    expect(issues).toEqual([]);
    expect(batch).toEqual({
      id: '019a-batch',
      timestamp: 1_700_000_000_000,
      depositor: { name: 'Curvenote', email: 'doi@curvenote.com' },
      registrant: 'Curvenote Inc.',
    });
    expect(preprint).toMatchObject({
      title: 'La Palma Seismicity 2021',
      subtitle: 'An analysis of earthquake swarms',
      date: new Date('2022-10-11T00:00:00.000Z'),
      license: 'https://creativecommons.org/licenses/by-sa/4.0/',
      doi_data: {
        doi: '10.62329/abcd1234',
        resource: 'https://doi.example.com/10.62329/abcd1234',
      },
      citations: { Oldenburg_2005: '10.1190/1.9781560801719.ch5' },
      institution: { name: 'Volcano Lab' },
    });
    expect(toXml(preprint!.abstract!)).toContain('<jats:p>In September 2021');
    expect(toXml(preprint!.contributors!)).toContain('<surname>Purves</surname>');
  });

  it('summarises the same values the preprint is built from', () => {
    const { summary } = mapPreprint(lapalmaSource(), lapalmaOptions);
    expect(summary).toEqual({
      contentType: 'PREPRINT',
      title: 'La Palma Seismicity 2021',
      subtitle: 'An analysis of earthquake swarms',
      date: '2022-10-11',
      authors: expect.arrayContaining([
        { name: 'Steve Purves', orcid: '0000-0002-0760-5497', type: 'PERSON', decidedBy: 'orcid' },
      ]),
      license: 'https://creativecommons.org/licenses/by-sa/4.0/',
      hasAbstract: true,
      citationCount: 1,
      postingServer: 'Volcano Lab',
    });
  });

  it('has no institution or posting server when the Site has no title', () => {
    const { preprint, summary } = mapPreprint(lapalmaSource({ siteTitle: '' }), lapalmaOptions);
    expect(preprint).not.toHaveProperty('institution');
    expect(summary).not.toHaveProperty('postingServer');
  });

  it('summarises the calendar day the preprint deposits', () => {
    const { preprint, summary } = mapPreprint(
      lapalmaSource({ dates: { submissionPublished: '2026-06-19' } }),
      lapalmaOptions,
    );
    expect(toXml(publicationDateXml(preprint!.date)!)).toContain('<day>19</day>');
    expect(summary?.date).toBe('2026-06-19');
  });

  it('leaves the summary out when something blocks', () => {
    const { summary } = mapPreprint(
      lapalmaSource({ frontmatter: { authors: [] } }),
      lapalmaOptions,
    );
    expect(summary).toBeUndefined();
  });

  it('uses the first publication as posted date, then WorkVersion.date', () => {
    const withoutSubmission = mapPreprint(
      lapalmaSource({ dates: { workVersion: '2021-11-10T00:00:00.000Z' } }),
      lapalmaOptions,
    );
    expect(withoutSubmission.preprint?.date).toEqual(new Date('2021-11-10T00:00:00.000Z'));
  });

  it('blocks on missing title, missing date and inactive site', () => {
    const { preprint, issues } = mapPreprint(
      lapalmaSource({
        frontmatter: { authors: [] },
        dates: {},
        doiConfig: {
          status: 'PENDING_ROLE',
          prefix: '10.5555',
          role: null,
          mode: 'CURVENOTE_PREFIX',
          prefix_owner: null,
        },
      }),
      lapalmaOptions,
    );
    expect(preprint).toBeUndefined();
    expect(issues.filter((i) => i.severity === 'blocking').map((i) => i.code)).toEqual([
      'site_not_active',
      'missing_title',
      'missing_date',
    ]);
  });

  it('warns on missing abstract, license and authors', () => {
    const { preprint, issues } = mapPreprint(
      lapalmaSource({
        abstractMdast: undefined,
        frontmatter: { title: 'T', authors: [], license: undefined },
      }),
      lapalmaOptions,
    );
    expect(preprint).toBeDefined();
    expect(preprint?.license).toBeUndefined();
    expect(preprint?.abstract).toBeUndefined();
    expect(issues.map((i) => i.message)).toEqual([
      'No authors found',
      'No abstract found',
      'No license information found',
    ]);
  });

  it('deposits a non-CC license that has a URL', () => {
    const { preprint, summary, issues } = mapPreprint(
      lapalmaSource({
        frontmatter: {
          ...lapalmaSource().frontmatter,
          license: { content: { id: 'MIT', url: 'https://opensource.org/licenses/MIT' } },
        },
      }),
      lapalmaOptions,
    );
    expect(preprint?.license).toBe('https://opensource.org/licenses/MIT');
    expect(summary?.license).toBe('https://opensource.org/licenses/MIT');
    expect(issues).toEqual([]);
  });

  it('names a license that has no URL and leaves it out', () => {
    const { preprint, issues } = mapPreprint(
      lapalmaSource({
        frontmatter: {
          ...lapalmaSource().frontmatter,
          license: { content: { id: 'Proprietary' } },
        },
      }),
      lapalmaOptions,
    );
    expect(preprint?.license).toBeUndefined();
    expect(issues).toEqual([
      {
        severity: 'warning',
        code: 'license_without_url',
        message: 'License "Proprietary" will not be included because it has no URL',
      },
    ]);
  });

  it('builds the deposit, leaving an author the site has not answered untyped', () => {
    const { preprint, summary, issues } = mapPreprint(
      lapalmaSource({
        frontmatter: { ...lapalmaSource().frontmatter, authors: [{ name: 'NorthLabs' }] },
      }),
      lapalmaOptions,
    );
    expect(preprint).toBeDefined();
    expect(summary?.authors).toEqual([
      { name: 'NorthLabs', orcid: undefined, type: null, decidedBy: null },
    ]);
    expect(issues.filter((i) => i.severity === 'blocking')).toEqual([]);
  });

  it("uses the site's saved author types", () => {
    const { summary } = mapPreprint(
      lapalmaSource({
        frontmatter: { ...lapalmaSource().frontmatter, authors: [{ name: 'NorthLabs' }] },
        savedAuthors: [{ name: 'NorthLabs', normalizedName: 'northlabs', type: 'ORGANIZATION' }],
      }),
      lapalmaOptions,
    );
    expect(summary?.authors).toEqual([
      { name: 'NorthLabs', type: 'ORGANIZATION', decidedBy: 'site' },
    ]);
  });

  it('omits citations when there are none', () => {
    const { preprint } = mapPreprint(lapalmaSource({ citations: {} }), lapalmaOptions);
    expect(preprint?.citations).toBeUndefined();
  });

  it('does not mutate the source abstractMdast', () => {
    // abstractFromMdast rewrites newlines in text nodes in place; a literal newline here makes
    // that mutation observable, so this test actually fails without the defensive clone.
    const abstractMdast = {
      type: 'root',
      children: [
        {
          type: 'block',
          data: { part: 'abstract' },
          children: [
            { type: 'paragraph', children: [{ type: 'text', value: 'Line one\nline two.' }] },
          ],
        },
      ],
    };
    const source = lapalmaSource({ abstractMdast });
    const before = structuredClone(source.abstractMdast);
    toDeposit(source, lapalmaOptions);
    expect(source.abstractMdast).toEqual(before);
  });
});

describe('toDeposit batch registrant', () => {
  const customConfig = {
    status: 'ACTIVE',
    prefix: '10.62329',
    role: null,
    mode: 'CUSTOM_PREFIX',
  } as const;

  it('is the prefix owner for a custom prefix', () => {
    const doiConfig = { ...customConfig, prefix_owner: 'Volcano Society' };
    const { batch } = toDeposit(lapalmaSource({ doiConfig }), lapalmaOptions);
    expect(batch.registrant).toBe('Volcano Society');
  });

  it('is unset for a custom prefix without an owner', () => {
    const doiConfig = { ...customConfig, prefix_owner: null };
    const { batch } = toDeposit(lapalmaSource({ doiConfig }), lapalmaOptions);
    expect(batch).not.toHaveProperty('registrant');
  });

  it('is unset when the site has no DOI config', () => {
    const { batch } = toDeposit(lapalmaSource({ doiConfig: null }), lapalmaOptions);
    expect(batch).not.toHaveProperty('registrant');
  });
});

const emOptions = {
  ...lapalmaOptions,
  doi: '10.69761/abcd1234',
  resourceUrl: 'https://doi.example.com/10.69761/abcd1234',
};

describe('toDeposit for a Journal Article', () => {
  it('has no posting server', () => {
    const mapped = toDeposit(em000009Source(), emOptions);
    expect(mapped.ready && mapped.summary).not.toHaveProperty('postingServer');
  });

  it('maps the article and its journal', () => {
    const mapped = toDeposit(em000009Source(), emOptions);
    expect(mapped.issues.filter((i) => i.severity === 'blocking')).toEqual([]);
    expect(mapped).toMatchObject({
      ready: true,
      body: {
        contentType: 'JOURNAL_ARTICLE',
        journal: { title: 'Elemental Microscopy', abbrevTitle: 'EM', doi: '10.69761/EM' },
        journalUrl: 'https://www.elementalmicroscopy.org',
        article: {
          title: expect.stringMatching(/^Unveiling Interfaces/),
          publication_dates: [new Date('2025-10-21')],
          doi_data: { doi: '10.69761/abcd1234' },
        },
      },
      summary: {
        contentType: 'JOURNAL_ARTICLE',
        date: '2025-10-21',
        journal: { title: 'Elemental Microscopy', doi: '10.69761/EM' },
      },
    });
    expect(mapped.body).not.toHaveProperty('article.institution');
  });

  it.each([
    ['journal_not_configured', { journal: null }],
    [
      'journal_doi_prefix_mismatch',
      { journal: { title: 'Elemental Microscopy', doi: '10.12345/EM' } },
    ],
    ['site_url_missing', { siteUrl: undefined }],
  ])('blocks with %s', (code, overrides) => {
    const mapped = toDeposit(em000009Source(overrides), emOptions);
    expect(mapped.ready).toBe(false);
    expect(mapped.issues.map((i) => i.code)).toContain(code);
  });

  it('maps a journal without DOI, which has no prefix to check', () => {
    const journal = { title: 'Coastal Ecology Letters', issnElectronic: '2768-4512' };
    const mapped = toDeposit(em000009Source({ journal }), emOptions);
    expect(mapped.issues.filter((i) => i.severity === 'blocking')).toEqual([]);
    expect(mapped).toMatchObject({
      ready: true,
      body: { journal },
      summary: { journal: { title: 'Coastal Ecology Letters' } },
    });
    expect(mapped.summary.journal).not.toHaveProperty('doi');
  });

  it('reads a lowercased journal DOI as the same prefix', () => {
    const { issues } = toDeposit(
      em000009Source({ journal: { title: 'Elemental Microscopy', doi: '10.69761/em' } }),
      emOptions,
    );
    expect(issues.map((i) => i.code)).not.toContain('journal_doi_prefix_mismatch');
  });

  it('adds no warning for a journal without ISSN', () => {
    const { issues } = toDeposit(em000009Source(), emOptions);
    expect(issues.map((i) => i.code).filter((c) => c.includes('issn'))).toEqual([]);
  });

  it('never checks the journal for a Preprint', () => {
    const { preprint, issues } = mapPreprint(lapalmaSource({ journal: null }), lapalmaOptions);
    expect(preprint).toBeDefined();
    expect(issues.map((i) => i.code).filter((c) => c.startsWith('journal_'))).toEqual([]);
  });

  it('blocks a Preprint on a site without a domain, since its DOI would have nowhere to open', () => {
    const mapped = toDeposit(lapalmaSource({ siteUrl: undefined }), lapalmaOptions);
    expect(mapped.ready).toBe(false);
    expect(mapped.issues.map((i) => i.code)).toContain('site_url_missing');
  });
});
