// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fakeFetch } from '../doi/testing.js';
import { CrossrefError } from './client.server.js';
import { lookupJournal, lookupJournalByIssn, searchJournals } from './journal.server.js';

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

describe('lookupJournal', () => {
  it('reads a journal record', async () => {
    const f = fakeFetch({ status: 200, body: fixture('works.200-journal.json') });
    expect(await lookupJournal('10.69761/EM', { fetch: f })).toEqual({
      type: 'journal',
      title: 'Elemental Microscopy',
      issnElectronic: null,
      issnPrint: null,
    });
    expect(String(f.mock.calls[0][0])).toBe('https://api.crossref.org/works/10.69761%2FEM');
  });

  it('reads which ISSN is electronic and which is print', async () => {
    const f = fakeFetch({ status: 200, body: fixture('works.200-journal-issn.json') });
    expect(await lookupJournal('10.5555/jex', { fetch: f })).toMatchObject({
      issnElectronic: '2049-3630',
      issnPrint: '0317-8471',
    });
  });

  it('leaves the print ISSN empty when Crossref only has an electronic one', async () => {
    const body = JSON.stringify({
      message: {
        type: 'journal',
        title: ['Notary Law Research'],
        ISSN: ['2722-287X'],
        'issn-type': [{ type: 'electronic', value: '2722-287X' }],
      },
    });
    const f = fakeFetch({ status: 200, body });
    expect(await lookupJournal('10.56444/nlr', { fetch: f })).toMatchObject({
      issnElectronic: '2722-287X',
      issnPrint: null,
    });
  });

  const issnsOf = async (ISSN: string[], issnTypes: { type: string; value: string }[]) => {
    const body = JSON.stringify({
      message: { type: 'journal', title: ['Journal of Examples'], ISSN, 'issn-type': issnTypes },
    });
    const found = await lookupJournal('10.5555/jex', {
      fetch: fakeFetch({ status: 200, body }),
    });
    return { issnElectronic: found?.issnElectronic, issnPrint: found?.issnPrint };
  };

  it('leaves out an ISSN whose check digit is wrong, which no save could match', async () => {
    const issns = [
      { type: 'electronic', value: '2049-3631' },
      { type: 'print', value: '0317-8471' },
    ];
    expect(await issnsOf(['2049-3631', '0317-8471'], issns)).toEqual({
      issnElectronic: null,
      issnPrint: '0317-8471',
    });
  });

  it('writes an ISSN Crossref gives without a hyphen as NNNN-NNNC', async () => {
    expect(await issnsOf(['20493630'], [{ type: 'electronic', value: '20493630' }])).toEqual({
      issnElectronic: '2049-3630',
      issnPrint: null,
    });
  });

  it('offers an ISSN Crossref lists as both electronic and print once, as electronic', async () => {
    const issnTypes = [
      { type: 'electronic', value: '2049-3630' },
      { type: 'print', value: '2049-3630' },
    ];
    expect(await issnsOf(['2049-3630'], issnTypes)).toEqual({
      issnElectronic: '2049-3630',
      issnPrint: null,
    });
  });

  it('reads only the typed ISSNs when Crossref also lists an untyped one', async () => {
    const issnTypes = [
      { type: 'electronic', value: '2049-3630' },
      { type: 'print', value: '0317-8471' },
    ];
    expect(await issnsOf(['2049-3630', '0317-8471', '1234-5679'], issnTypes)).toEqual({
      issnElectronic: '2049-3630',
      issnPrint: '0317-8471',
    });
  });

  it('reads untyped ISSNs as Crossref’s deposit schema does: the first as print', async () => {
    expect(await issnsOf(['0317-8471', '2049-3630'], [])).toEqual({
      issnElectronic: '2049-3630',
      issnPrint: '0317-8471',
    });
  });

  it('reports the type of a DOI that is not a journal', async () => {
    const f = fakeFetch({ status: 200, body: fixture('works.200-article.json') });
    expect((await lookupJournal('10.69761/hwxv7962', { fetch: f }))?.type).toBe('journal-article');
  });

  it('answers null for an unknown DOI', async () => {
    const f = fakeFetch({ status: 404, body: fixture('works.404-not-found.txt') });
    expect(await lookupJournal('10.69761/nope', { fetch: f })).toBeNull();
  });

  it('throws CrossrefError on a 503 or an unexpected body', async () => {
    await expect(
      lookupJournal('10.69761/EM', { fetch: fakeFetch({ status: 503, body: '' }) }),
    ).rejects.toBeInstanceOf(CrossrefError);
    await expect(
      lookupJournal('10.69761/EM', { fetch: fakeFetch({ status: 200, body: '{}' }) }),
    ).rejects.toBeInstanceOf(CrossrefError);
  });
});

describe('searchJournals', () => {
  it('reads every journal Crossref matches', async () => {
    const f = fakeFetch({ status: 200, body: fixture('works.200-journal-search.json') });
    expect(await searchJournals('OpenNotes Journal', '10.62329', { fetch: f })).toEqual([
      {
        doi: '10.62329/fxdg3668',
        title: 'OpenNotes',
        issnElectronic: null,
        issnPrint: null,
      },
      {
        doi: '10.62329/ntcn7423',
        title: 'OpenNotes: Journal of Small Open Research Notes',
        issnElectronic: null,
        issnPrint: null,
      },
    ]);
  });

  it('searches journal records under one prefix', async () => {
    const f = fakeFetch({ status: 200, body: fixture('works.200-journal-search.json') });
    await searchJournals('OpenNotes & co', '10.62329', { fetch: f });
    expect(String(f.mock.calls[0][0])).toBe(
      'https://api.crossref.org/works?query.bibliographic=OpenNotes%20%26%20co&filter=type%3Ajournal%2Cprefix%3A10.62329&rows=10&select=DOI%2Ctitle%2CISSN%2Cissn-type%2Ctype',
    );
  });

  it('reads the ISSNs and an empty title of a match', async () => {
    const body = JSON.stringify({
      message: {
        items: [
          {
            DOI: '10.5555/jex',
            type: 'journal',
            ISSN: ['2049-3630'],
            'issn-type': [{ type: 'print', value: '2049-3630' }],
          },
        ],
      },
    });
    const f = fakeFetch({ status: 200, body });
    expect(await searchJournals('jex', '10.5555', { fetch: f })).toEqual([
      {
        doi: '10.5555/jex',
        title: '',
        issnElectronic: null,
        issnPrint: '2049-3630',
      },
    ]);
  });

  it('throws CrossrefError on a 503 or an unexpected body', async () => {
    await expect(
      searchJournals('jex', '10.5555', { fetch: fakeFetch({ status: 503, body: '' }) }),
    ).rejects.toBeInstanceOf(CrossrefError);
    await expect(
      searchJournals('jex', '10.5555', { fetch: fakeFetch({ status: 200, body: '{}' }) }),
    ).rejects.toBeInstanceOf(CrossrefError);
  });
});

describe('lookupJournalByIssn', () => {
  const EMPTY = JSON.stringify({ message: { items: [] } });

  it('reads the journal and the title DOIs Crossref has for an ISSN', async () => {
    const f = fakeFetch(
      { status: 200, body: fixture('journals.200-issn.json') },
      { status: 200, body: fixture('works.200-journal-by-issn.json') },
    );
    expect(await lookupJournalByIssn('2768-4512', { fetch: f })).toEqual({
      title: 'Coastal Ecology Letters',
      issnElectronic: '2768-4512',
      issnPrint: null,
      dois: ['10.55120/coastal-ecol', '10.55120/cel'],
    });
    expect(String(f.mock.calls[0][0])).toBe('https://api.crossref.org/journals/2768-4512');
    expect(String(f.mock.calls[1][0])).toBe(
      'https://api.crossref.org/works?filter=issn%3A2768-4512%2Ctype%3Ajournal&rows=10&select=DOI',
    );
  });

  it('answers no DOIs for a journal Crossref knows by its ISSN alone', async () => {
    const f = fakeFetch(
      { status: 200, body: fixture('journals.200-issn.json') },
      { status: 200, body: EMPTY },
    );
    expect((await lookupJournalByIssn('2768-4512', { fetch: f }))?.dois).toEqual([]);
  });

  it('reads an ISSN Crossref lists without a type as print, as its deposit schema does', async () => {
    const f = fakeFetch(
      { status: 200, body: JSON.stringify({ message: { title: 'X', ISSN: ['2768-4512'] } }) },
      { status: 200, body: EMPTY },
    );
    expect(await lookupJournalByIssn('2768-4512', { fetch: f })).toMatchObject({
      issnElectronic: null,
      issnPrint: '2768-4512',
    });
  });

  it('answers null for an ISSN Crossref does not know, without a second call', async () => {
    const f = fakeFetch({ status: 404, body: fixture('journals.404-not-found.txt') });
    expect(await lookupJournalByIssn('2768-4512', { fetch: f })).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('throws CrossrefError on a 503 or an unexpected body', async () => {
    await expect(
      lookupJournalByIssn('2768-4512', { fetch: fakeFetch({ status: 503, body: '' }) }),
    ).rejects.toBeInstanceOf(CrossrefError);
    await expect(
      lookupJournalByIssn('2768-4512', {
        fetch: fakeFetch(
          { status: 200, body: fixture('journals.200-issn.json') },
          { status: 200, body: '{}' },
        ),
      }),
    ).rejects.toBeInstanceOf(CrossrefError);
  });
});
