// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('@curvenote/scms-db', () => ({ ActivityType: {} }));

import { fakeFetch, makeDeps, row, wroteNothing } from './testing.js';
import { searchSiteJournals } from './journal.search.server.js';

const searchBody = readFileSync(
  new URL('../crossref/fixtures/works.200-journal-search.json', import.meta.url),
  'utf8',
);
const journalBody = JSON.stringify({
  message: { type: 'journal', title: ['OpenNotes: Journal of Small Open Research Notes'] },
});
const openNotes = {
  title: 'OpenNotes: Journal of Small Open Research Notes',
  doi: '10.62329/ntcn7423',
  issnElectronic: null,
  issnPrint: null,
  takenByOtherSite: false,
};

function setup(...replies: Parameters<typeof fakeFetch>) {
  const { deps, prisma, fetchMock } = makeDeps(fakeFetch(...replies));
  prisma.siteDoiConfig.findUnique.mockResolvedValue(
    row({ mode: 'CURVENOTE_PREFIX', prefix: '10.62329', status: 'ACTIVE', role: 'curv' }),
  );
  return { deps, prisma, fetchMock };
}

describe('searchSiteJournals', () => {
  test('answers no matches for a blank query without calling Crossref', async () => {
    const { deps, fetchMock } = setup();
    expect(await searchSiteJournals(deps, { siteId: 'site-a', query: '  ' })).toEqual({
      ok: true,
      config: null,
      matches: [],
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('looks up a pasted DOI link as that one journal', async () => {
    const { deps, prisma, fetchMock } = setup({ status: 200, body: journalBody });
    const query = 'https://doi.org/10.62329/ntcn7423';
    expect(await searchSiteJournals(deps, { siteId: 'site-a', query })).toEqual({
      ok: true,
      config: null,
      matches: [openNotes],
    });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://api.crossref.org/works/10.62329%2Fntcn7423',
    );
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('answers no matches for a DOI Crossref does not know', async () => {
    const { deps } = setup({ status: 404, body: 'Resource not found.' });
    const query = '10.62329/nope';
    expect(await searchSiteJournals(deps, { siteId: 'site-a', query })).toEqual({
      ok: true,
      config: null,
      matches: [],
    });
  });

  test('marks a pasted DOI another Site already uses', async () => {
    const { deps, prisma } = setup({ status: 200, body: journalBody });
    prisma.siteDoiContainer.findFirst.mockResolvedValueOnce({ id: 'journal-b' });
    const query = '10.62329/ntcn7423';
    expect(await searchSiteJournals(deps, { siteId: 'site-a', query })).toEqual({
      ok: true,
      config: null,
      matches: [{ ...openNotes, takenByOtherSite: true }],
    });
    expect(prisma.siteDoiContainer.findFirst.mock.calls[0][0].where.site_id).toEqual({
      not: 'site-a',
    });
  });

  test('refuses a pasted DOI that is not a journal', async () => {
    const { deps } = setup({
      status: 200,
      body: JSON.stringify({ message: { type: 'journal-article', title: ['X'] } }),
    });
    expect(
      await searchSiteJournals(deps, { siteId: 'site-a', query: '10.62329/ntcn7423' }),
    ).toMatchObject({
      ok: false,
      field: 'doi',
      error: 'This DOI is registered at Crossref as journal-article, not a journal.',
    });
  });

  test('refuses a DOI outside the Site’s prefix', async () => {
    const { deps, fetchMock } = setup();
    const query = '10.12345/ntcn7423';
    expect(await searchSiteJournals(deps, { siteId: 'site-a', query })).toMatchObject({
      ok: false,
      status: 400,
      field: 'doi',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('searches titles under the Site’s prefix', async () => {
    const { deps, fetchMock } = setup({ status: 200, body: searchBody });
    const result = await searchSiteJournals(deps, { siteId: 'site-a', query: 'OpenNotes Journal' });
    expect(result).toEqual({
      ok: true,
      config: null,
      matches: [{ ...openNotes, title: 'OpenNotes', doi: '10.62329/fxdg3668' }, openNotes],
    });
    expect(String(fetchMock.mock.calls[0][0])).toContain('prefix%3A10.62329');
  });

  test('marks a match another Site already uses', async () => {
    const { deps, prisma } = setup({ status: 200, body: searchBody });
    prisma.siteDoiContainer.findFirst.mockImplementation(async ({ where }) =>
      where.doi?.equals === '10.62329/ntcn7423' ? { id: 'journal-b' } : null,
    );
    const result = await searchSiteJournals(deps, { siteId: 'site-a', query: 'OpenNotes' });
    expect(result).toMatchObject({
      matches: [{ takenByOtherSite: false }, { takenByOtherSite: true }],
    });
  });

  test('answers 502 when Crossref is down', async () => {
    const { deps } = setup({ status: 503, body: '' });
    expect(await searchSiteJournals(deps, { siteId: 'site-a', query: 'OpenNotes' })).toEqual({
      ok: false,
      status: 502,
      error: 'Crossref is unavailable, try again later. Nothing was saved.',
    });
  });

  test('answers stale when the Site has no DOI settings', async () => {
    const { deps, prisma } = setup();
    prisma.siteDoiConfig.findUnique.mockResolvedValue(null);
    expect(await searchSiteJournals(deps, { siteId: 'site-a', query: 'OpenNotes' })).toMatchObject({
      ok: false,
      status: 409,
    });
  });

  describe('by ISSN', () => {
    const issnJournal = JSON.stringify({
      message: {
        title: 'Coastal Ecology Letters',
        'issn-type': [{ type: 'electronic', value: '2768-4512' }],
      },
    });
    const titleDois = (...dois: string[]) =>
      JSON.stringify({ message: { items: dois.map((DOI) => ({ DOI })) } });
    const coastal = {
      title: 'Coastal Ecology Letters',
      doi: null,
      issnElectronic: '2768-4512',
      issnPrint: null,
      takenByOtherSite: false,
    };

    function setupCoastal(...replies: Parameters<typeof fakeFetch>) {
      const ctx = setup(...replies);
      ctx.prisma.siteDoiConfig.findUnique.mockResolvedValue(
        row({ prefix: '10.55120', status: 'ACTIVE', role: 'cel' }),
      );
      return ctx;
    }

    test('finds a journal Crossref knows by its ISSN alone, as one match without DOI', async () => {
      const { deps, fetchMock } = setupCoastal(
        { status: 200, body: issnJournal },
        { status: 200, body: titleDois() },
      );
      expect(await searchSiteJournals(deps, { siteId: 'site-a', query: '27684512' })).toEqual({
        ok: true,
        config: null,
        matches: [coastal],
      });
      expect(String(fetchMock.mock.calls[0][0])).toBe(
        'https://api.crossref.org/journals/2768-4512',
      );
    });

    test('answers one match per journal DOI Crossref has for the ISSN', async () => {
      const { deps } = setupCoastal(
        { status: 200, body: issnJournal },
        { status: 200, body: titleDois('10.55120/coastal-ecol', '10.55120/cel') },
      );
      expect(
        await searchSiteJournals(deps, { siteId: 'site-a', query: '2768-4512' }),
      ).toMatchObject({
        matches: [{ doi: '10.55120/coastal-ecol' }, { doi: '10.55120/cel' }],
      });
    });

    test('marks a journal DOI outside the Site’s prefix', async () => {
      const { deps } = setupCoastal(
        { status: 200, body: issnJournal },
        { status: 200, body: titleDois('10.1155/cel') },
      );
      expect(
        await searchSiteJournals(deps, { siteId: 'site-a', query: '2768-4512' }),
      ).toMatchObject({ matches: [{ doi: '10.1155/cel', outsidePrefix: true }] });
    });

    test('marks a journal without DOI whose ISSN another Site uses', async () => {
      const { deps, prisma } = setupCoastal(
        { status: 200, body: issnJournal },
        { status: 200, body: titleDois() },
      );
      prisma.siteDoiContainer.findFirst.mockResolvedValueOnce({ id: 'journal-b' });
      expect(
        await searchSiteJournals(deps, { siteId: 'site-a', query: '2768-4512' }),
      ).toMatchObject({ matches: [{ ...coastal, takenByOtherSite: true }] });
    });

    test('marks a journal with a DOI whose ISSN another Site uses', async () => {
      const { deps, prisma } = setupCoastal(
        { status: 200, body: issnJournal },
        { status: 200, body: titleDois('10.55120/cel') },
      );
      prisma.siteDoiContainer.findFirst.mockImplementation(async ({ where }) =>
        where.OR ? { id: 'journal-b' } : null,
      );
      expect(
        await searchSiteJournals(deps, { siteId: 'site-a', query: '2768-4512' }),
      ).toMatchObject({ matches: [{ doi: '10.55120/cel', takenByOtherSite: true }] });
    });

    test('answers no matches for an ISSN Crossref does not know', async () => {
      const { deps } = setupCoastal({ status: 404, body: 'Resource not found.' });
      expect(await searchSiteJournals(deps, { siteId: 'site-a', query: '2768-4512' })).toEqual({
        ok: true,
        config: null,
        matches: [],
      });
    });
  });
});
