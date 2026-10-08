// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';

vi.mock('@curvenote/scms-db', () => ({ ActivityType: {} }));

import { fakeFetch, makeDeps, row, wroteNothing } from './testing.js';
import { lookupSiteJournal } from './journal.lookup.server.js';

const journalBody = JSON.stringify({
  message: {
    type: 'journal',
    title: ['Elemental Microscopy'],
    ISSN: ['2049-3630'],
    'issn-type': [{ type: 'electronic', value: '2049-3630' }],
  },
});
const input = {
  siteId: 'site-a',
  doi: 'https://doi.org/10.69761/EM',
};

function setup(...replies: Parameters<typeof fakeFetch>) {
  const { deps, prisma, fetchMock } = makeDeps(fakeFetch(...replies));
  prisma.siteDoiConfig.findUnique.mockResolvedValue(
    row({ prefix: '10.69761', status: 'ACTIVE', role: 'msa' }),
  );
  return { deps, prisma, fetchMock };
}

describe('lookupSiteJournal', () => {
  test('answers the journal as Crossref has it, and writes nothing', async () => {
    const { deps, prisma } = setup({ status: 200, body: journalBody });
    expect(await lookupSiteJournal(deps, input)).toEqual({
      ok: true,
      config: null,
      found: {
        title: 'Elemental Microscopy',
        doi: '10.69761/EM',
        issnElectronic: '2049-3630',
        issnPrint: null,
      },
    });
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('answers no journal when Crossref does not know the DOI', async () => {
    const { deps } = setup({ status: 404, body: 'Resource not found.' });
    expect(await lookupSiteJournal(deps, input)).toEqual({ ok: true, config: null, found: null });
  });

  test('refuses a DOI outside the Site’s prefix without calling Crossref', async () => {
    const { deps, fetchMock } = setup();
    expect(await lookupSiteJournal(deps, { ...input, doi: '10.12345/EM' })).toMatchObject({
      ok: false,
      field: 'doi',
      error: 'The journal DOI must use your prefix 10.69761.',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('refuses a DOI another Site uses, but not the Site’s own', async () => {
    const { deps, prisma } = setup({ status: 200, body: journalBody });
    prisma.siteDoiContainer.findFirst.mockResolvedValueOnce({ id: 'journal-b' });
    expect(await lookupSiteJournal(deps, input)).toMatchObject({
      ok: false,
      error: 'This journal DOI is already used by another Site.',
    });
    expect(prisma.siteDoiContainer.findFirst.mock.calls[0][0].where.site_id).toEqual({
      not: 'site-a',
    });
  });

  test('refuses a DOI that is not a journal', async () => {
    const { deps } = setup({
      status: 200,
      body: JSON.stringify({ message: { type: 'journal-article', title: ['X'] } }),
    });
    expect(await lookupSiteJournal(deps, input)).toMatchObject({
      ok: false,
      field: 'doi',
      error: 'This DOI is registered at Crossref as journal-article, not a journal.',
    });
  });

  test('answers 502 when Crossref is down', async () => {
    const { deps } = setup({ status: 503, body: '' });
    expect(await lookupSiteJournal(deps, input)).toMatchObject({ ok: false, status: 502 });
  });
});
