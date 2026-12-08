// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';

vi.mock('@curvenote/scms-db', () => ({
  ActivityType: { SITE_DOI_CONFIG_UPDATED: 'SITE_DOI_CONFIG_UPDATED' },
}));

import { DOI_ERRORS } from './errors.js';
import { fakeFetch, journalRow, makeDeps, row, wroteNothing } from './testing.js';
import { removeJournal, updateJournal } from './journal.server.js';
import { searchSiteJournals } from './journal.search.server.js';
import type { UpdateJournalInput } from './journal.server.js';

const admin = { userId: 'user-1', canManageDoiRoles: false };
const journalBody = (title: string, issns: string[] = []) =>
  JSON.stringify({
    status: 'ok',
    message: {
      type: 'journal',
      title: [title],
      ISSN: issns,
      'issn-type': issns.map((value) => ({ type: 'electronic', value })),
    },
  });
const notFound = { status: 404, body: 'Resource not found.' };

function input(overrides: Partial<UpdateJournalInput> = {}): UpdateJournalInput {
  return {
    siteId: 'site-a',
    actor: admin,
    title: 'Elemental Microscopy',
    abbrevTitle: 'EM',
    doi: '10.69761/EM',
    issnElectronic: '',
    issnPrint: '',
    ...overrides,
  };
}

function setup(...replies: Parameters<typeof fakeFetch>) {
  const { deps, prisma, fetchMock } = makeDeps(fakeFetch(...replies));
  prisma.siteDoiConfig.findUnique.mockResolvedValue(
    row({ prefix: '10.69761', status: 'ACTIVE', role: 'msa' }),
  );
  return { deps, prisma, fetchMock };
}

const saved = {
  title: 'Elemental Microscopy',
  abbrev_title: 'EM',
  doi: '10.69761/EM',
  issn_electronic: null,
  issn_print: null,
  crossref_known: false,
};

describe('updateJournal', () => {
  test('saves a journal Crossref already has, and logs it', async () => {
    const { deps, prisma } = setup({ status: 200, body: journalBody('Elemental Microscopy') });
    const result = await updateJournal(deps, input({ doi: 'https://doi.org/10.69761/EM' }));
    expect(result).toMatchObject({ ok: true, info: 'Journal saved.' });
    expect(prisma.siteDoiContainer.upsert.mock.calls[0][0].create).toMatchObject({
      doi: '10.69761/EM',
      issn_electronic: null,
    });
    expect(prisma.activity.create.mock.calls[0][0].data.data).toMatchObject({
      action: 'update-journal',
      journal: { title: 'Elemental Microscopy', doi: '10.69761/EM' },
    });
  });

  test('says Crossref will create a journal it does not know', async () => {
    const { deps } = setup(notFound);
    expect(await updateJournal(deps, input())).toMatchObject({
      ok: true,
      info: 'Journal saved. Crossref will create it with its first article.',
    });
  });

  test('saves a journal on Curvenote’s prefix', async () => {
    const { deps, prisma } = setup(notFound);
    prisma.siteDoiConfig.findUnique.mockResolvedValue(
      row({ mode: 'CURVENOTE_PREFIX', prefix: '10.62329', status: 'ACTIVE' }),
    );
    expect(await updateJournal(deps, input({ doi: '10.62329/em-test' }))).toMatchObject({
      ok: true,
    });
  });

  test.each([
    [{ title: '  ' }, 'title', 'Enter the journal title.'],
    [{ title: 'x'.repeat(256) }, 'title', 'The journal title must be 255 characters or fewer.'],
    [{ doi: '10.69761' }, 'doi', 'Enter a DOI such as 10.1234/journal.'],
    [{ doi: '10.12345/EM' }, 'doi', 'The journal DOI must use your prefix 10.69761.'],
    [{ issnElectronic: '2049-3631' }, 'issnElectronic', 'Enter a valid ISSN such as 2049-3630.'],
    [
      { issnElectronic: '2049-3630', issnPrint: '20493630' },
      'issnPrint',
      'The print and electronic ISSNs must differ.',
    ],
    [
      { abbrevTitle: 'x'.repeat(151) },
      'abbrevTitle',
      'The abbreviated title must be 150 characters or fewer.',
    ],
  ])('refuses %o on %s without calling Crossref', async (overrides, field, error) => {
    const { deps, prisma, fetchMock } = setup();
    expect(await updateJournal(deps, input(overrides))).toEqual({
      ok: false,
      status: 400,
      error,
      field,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('saves a journal with a 150-character abbreviated title', async () => {
    const { deps, prisma } = setup({ status: 404, body: 'Resource not found.' });
    const abbrev150 = 'x'.repeat(150);
    expect(await updateJournal(deps, input({ abbrevTitle: abbrev150 }))).toMatchObject({
      ok: true,
    });
    expect(prisma.siteDoiContainer.upsert.mock.calls[0][0].create.abbrev_title).toBe(abbrev150);
  });

  test('refuses a journal DOI another Site already uses, without calling Crossref', async () => {
    const { deps, prisma, fetchMock } = setup();
    prisma.siteDoiContainer.findFirst.mockResolvedValue({ id: 'journal-b' });
    expect(await updateJournal(deps, input({ doi: '10.69761/em' }))).toEqual({
      ok: false,
      status: 400,
      error: 'This journal DOI is already used by another Site.',
      field: 'doi',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('does not look for other Sites when the journal DOI is unchanged', async () => {
    const { deps, prisma } = setup();
    prisma.siteDoiContainer.findUnique.mockResolvedValue(saved);
    await updateJournal(deps, input({ abbrevTitle: 'Elem. Microsc.' }));
    expect(prisma.siteDoiContainer.findFirst).not.toHaveBeenCalled();
  });

  test('refuses a title that differs from Crossref’s, even by case', async () => {
    const { deps, prisma } = setup({ status: 200, body: journalBody('Elemental Microscopy') });
    expect(await updateJournal(deps, input({ title: 'Elemental microscopy' }))).toEqual({
      ok: false,
      status: 400,
      error: 'Crossref has this journal as "Elemental Microscopy".',
      field: 'title',
    });
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('refuses ISSNs that differ from Crossref’s', async () => {
    const { deps } = setup({
      status: 200,
      body: journalBody('Elemental Microscopy', ['2049-3630']),
    });
    expect(await updateJournal(deps, input())).toEqual({
      ok: false,
      status: 400,
      error: 'Crossref has this journal with ISSN 2049-3630.',
      field: 'issnElectronic',
    });
  });

  test('refuses a DOI that is not a journal', async () => {
    const { deps } = setup({
      status: 200,
      body: JSON.stringify({ message: { type: 'journal-article', title: ['X'] } }),
    });
    expect(await updateJournal(deps, input())).toMatchObject({
      ok: false,
      field: 'doi',
      error: 'This DOI is registered at Crossref as journal-article, not a journal.',
    });
  });

  test('answers 502 and saves nothing when Crossref is down', async () => {
    const { deps, prisma } = setup({ status: 503, body: '' });
    expect(await updateJournal(deps, input())).toMatchObject({ ok: false, status: 502 });
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('refuses identity changes once Journal Articles are registered', async () => {
    const { deps, prisma } = setup();
    prisma.siteDoiContainer.findUnique.mockResolvedValue(saved);
    prisma.doiRegistration.findMany.mockResolvedValue([{ status: 'REGISTERED' }]);
    expect(await updateJournal(deps, input({ doi: '10.69761/EM2' }))).toEqual({
      ok: false,
      status: 409,
      error: DOI_ERRORS.journalLocked,
    });
  });

  test('pauses identity changes while a Journal Article is submitting', async () => {
    const { deps, prisma } = setup();
    prisma.siteDoiContainer.findUnique.mockResolvedValue(saved);
    prisma.doiRegistration.findMany.mockResolvedValue([{ status: 'SUBMITTING' }]);
    expect(await updateJournal(deps, input({ doi: '10.69761/EM2' }))).toEqual({
      ok: false,
      status: 409,
      error: DOI_ERRORS.journalBusy,
    });
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('saves only the abbreviation while a Journal Article is submitting', async () => {
    const { deps, prisma } = setup();
    prisma.siteDoiContainer.findUnique.mockResolvedValue(saved);
    prisma.doiRegistration.findMany.mockResolvedValue([{ status: 'SUBMITTING' }]);
    expect(await updateJournal(deps, input({ abbrevTitle: 'Elem. Microsc.' }))).toMatchObject({
      ok: true,
    });
  });

  test('allows identity changes when no registration is live', async () => {
    const { deps, prisma } = setup(notFound);
    prisma.siteDoiContainer.findUnique.mockResolvedValue(saved);
    prisma.doiRegistration.findMany.mockResolvedValue([]);
    expect(await updateJournal(deps, input({ doi: '10.69761/EM2' }))).toMatchObject({ ok: true });
  });

  test('saves only the abbreviation on a locked journal, without calling Crossref', async () => {
    const { deps, prisma, fetchMock } = setup();
    prisma.siteDoiContainer.findUnique.mockResolvedValue(saved);
    prisma.doiRegistration.findMany.mockResolvedValue([{ status: 'REGISTERED' }]);
    expect(await updateJournal(deps, input({ abbrevTitle: 'Elem. Microsc.' }))).toMatchObject({
      ok: true,
      info: 'Journal saved.',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.siteDoiContainer.upsert.mock.calls[0][0].update.abbrev_title).toBe(
      'Elem. Microsc.',
    );
  });

  test('saves a DOI edit that only changes letter case', async () => {
    const { deps, prisma } = setup();
    prisma.siteDoiContainer.findUnique.mockResolvedValue(saved);
    expect(await updateJournal(deps, input({ doi: '10.69761/em' }))).toMatchObject({ ok: true });
    expect(prisma.siteDoiContainer.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.siteDoiContainer.upsert.mock.calls[0][0].update).toMatchObject({
      doi: '10.69761/em',
    });
  });

  test('is stale when another admin created the journal first', async () => {
    const { deps, prisma } = setup(notFound);
    prisma.siteDoiContainer.upsert.mockRejectedValue({ code: 'P2002' });
    expect(await updateJournal(deps, input())).toMatchObject({ ok: false, status: 409 });
  });

  test('saves a journal another admin removed meanwhile, creating it again', async () => {
    const { deps, prisma } = setup(notFound);
    expect(await updateJournal(deps, input())).toMatchObject({ ok: true });
    expect(prisma.siteDoiContainer.upsert).toHaveBeenCalledTimes(1);
  });

  test('remembers that Crossref knew the journal', async () => {
    const { deps, prisma } = setup({ status: 200, body: journalBody('Elemental Microscopy') });
    await updateJournal(deps, input());
    expect(prisma.siteDoiContainer.upsert.mock.calls[0][0].create.crossref_known).toBe(true);
  });

  test('remembers that Crossref did not know the journal', async () => {
    const { deps, prisma } = setup(notFound);
    await updateJournal(deps, input());
    expect(prisma.siteDoiContainer.upsert.mock.calls[0][0].create.crossref_known).toBe(false);
  });

  test.each([true, false])(
    'keeps crossref_known=%s when only the abbreviation changes',
    async (known) => {
      const { deps, prisma, fetchMock } = setup();
      prisma.siteDoiContainer.findUnique.mockResolvedValue({ ...saved, crossref_known: known });
      await updateJournal(deps, input({ abbrevTitle: 'Elem. Microsc.' }));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(prisma.siteDoiContainer.upsert.mock.calls[0][0].update.crossref_known).toBe(known);
    },
  );

  test('saves Crossref’s record when it has only an electronic ISSN', async () => {
    const { deps, prisma } = setup({
      status: 200,
      body: journalBody('Elemental Microscopy', ['2049-3630']),
    });
    expect(await updateJournal(deps, input({ issnElectronic: '2049-3630' }))).toMatchObject({
      ok: true,
    });
    expect(prisma.siteDoiContainer.upsert.mock.calls[0][0].create).toMatchObject({
      issn_electronic: '2049-3630',
      issn_print: null,
    });
  });

  const issnBody = (issns: { type: 'electronic' | 'print'; value: string }[]) =>
    JSON.stringify({
      status: 'ok',
      message: {
        type: 'journal',
        title: ['Elemental Microscopy'],
        ISSN: issns.map((issn) => issn.value),
        'issn-type': issns,
      },
    });

  test('accepts Crossref’s ISSNs written without a hyphen', async () => {
    const { deps } = setup({
      status: 200,
      body: issnBody([{ type: 'electronic', value: '20493630' }]),
    });
    expect(await updateJournal(deps, input({ issnElectronic: '2049-3630' }))).toMatchObject({
      ok: true,
    });
  });

  test('points an ISSN mismatch at the print field when the print ISSN differs', async () => {
    const { deps } = setup({
      status: 200,
      body: issnBody([{ type: 'electronic', value: '2049-3630' }]),
    });
    expect(await updateJournal(deps, input({ issnPrint: '0317-8471' }))).toMatchObject({
      ok: false,
      field: 'issnPrint',
      error: 'Crossref has this journal with ISSN 2049-3630.',
    });
  });

  test('points a missing ISSN at the empty field', async () => {
    const { deps } = setup({
      status: 200,
      body: issnBody([
        { type: 'electronic', value: '2049-3630' },
        { type: 'print', value: '0317-8471' },
      ]),
    });
    expect(await updateJournal(deps, input({ issnElectronic: '2049-3630' }))).toMatchObject({
      ok: false,
      field: 'issnPrint',
    });
  });

  async function saveWhatDoiSearchFound(body: string) {
    const { deps, prisma } = setup({ status: 200, body }, { status: 200, body });
    const searched = await searchSiteJournals(deps, { siteId: 'site-a', query: '10.69761/EM' });
    const match = searched.ok ? searched.matches?.[0] : undefined;
    if (!match) {
      throw new Error('search did not find the journal');
    }
    const result = await updateJournal(
      deps,
      input({
        title: match.title,
        doi: match.doi,
        issnElectronic: match.issnElectronic ?? '',
        issnPrint: match.issnPrint ?? '',
      }),
    );
    return { result, created: prisma.siteDoiContainer.upsert.mock.calls[0]?.[0].create };
  }

  test('saves what a DOI search found, end to end', async () => {
    const body = issnBody([
      { type: 'electronic', value: '20493630' },
      { type: 'print', value: '0317-8471' },
    ]);
    const { result, created } = await saveWhatDoiSearchFound(body);
    expect(result).toMatchObject({ ok: true, info: 'Journal saved.' });
    expect(created).toMatchObject({
      issn_electronic: '2049-3630',
      issn_print: '0317-8471',
      crossref_known: true,
    });
  });

  test('saves what a DOI search found when Crossref also lists an untyped ISSN', async () => {
    const body = JSON.stringify({
      status: 'ok',
      message: {
        type: 'journal',
        title: ['Elemental Microscopy'],
        ISSN: ['2049-3630', '0317-8471', '1234-5679'],
        'issn-type': [
          { type: 'electronic', value: '2049-3630' },
          { type: 'print', value: '0317-8471' },
        ],
      },
    });
    const { result, created } = await saveWhatDoiSearchFound(body);
    expect(result).toMatchObject({ ok: true });
    expect(created).toMatchObject({ issn_electronic: '2049-3630', issn_print: '0317-8471' });
  });

  test('refuses an untyped ISSN Crossref lists beside its typed ones, as its card leaves it out', async () => {
    const body = JSON.stringify({
      status: 'ok',
      message: {
        type: 'journal',
        title: ['Elemental Microscopy'],
        ISSN: ['2049-3630', '0317-8471'],
        'issn-type': [{ type: 'electronic', value: '2049-3630' }],
      },
    });
    const { deps } = setup({ status: 200, body });
    expect(
      await updateJournal(deps, input({ issnElectronic: '2049-3630', issnPrint: '0317-8471' })),
    ).toMatchObject({
      ok: false,
      field: 'issnPrint',
      error: 'Crossref has this journal with ISSN 2049-3630.',
    });
  });

  test('saves what a DOI search found when Crossref lists one ISSN as electronic and print', async () => {
    const body = issnBody([
      { type: 'electronic', value: '2049-3630' },
      { type: 'print', value: '2049-3630' },
    ]);
    const { result, created } = await saveWhatDoiSearchFound(body);
    expect(result).toMatchObject({ ok: true });
    expect(created).toMatchObject({ issn_electronic: '2049-3630', issn_print: null });
  });

  test('writes nothing when nothing changed, even on a locked journal', async () => {
    const { deps, prisma, fetchMock } = setup();
    prisma.siteDoiContainer.findUnique.mockResolvedValue(saved);
    prisma.doiRegistration.findMany.mockResolvedValue([{ status: 'REGISTERED' }]);
    expect(await updateJournal(deps, input())).toMatchObject({
      ok: true,
      info: 'Journal saved.',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(wroteNothing(prisma)).toBe(true);
  });

  const savedIssns = { ...saved, issn_electronic: '2049-3630', issn_print: '0317-8471' };
  const swapped = input({ issnElectronic: '0317-8471', issnPrint: '2049-3630' });

  test('checks swapped electronic and print ISSNs with Crossref, then saves them', async () => {
    const { deps, prisma, fetchMock } = setup(notFound, notFound, notFound);
    prisma.siteDoiContainer.findUnique.mockResolvedValue(savedIssns);
    expect(await updateJournal(deps, swapped)).toMatchObject({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(prisma.siteDoiContainer.upsert.mock.calls[0][0].update).toMatchObject({
      issn_electronic: '0317-8471',
      issn_print: '2049-3630',
    });
  });

  test('refuses swapped electronic and print ISSNs on a locked journal', async () => {
    const { deps, prisma } = setup();
    prisma.siteDoiContainer.findUnique.mockResolvedValue(savedIssns);
    prisma.doiRegistration.findMany.mockResolvedValue([{ status: 'REGISTERED' }]);
    expect(await updateJournal(deps, swapped)).toEqual({
      ok: false,
      status: 409,
      error: DOI_ERRORS.journalLocked,
    });
    expect(wroteNothing(prisma)).toBe(true);
  });

  test.each([
    ['adds a print ISSN', { issnElectronic: '2049-3630', issnPrint: '0317-8471' }],
    ['changes the electronic ISSN', { issnElectronic: '1234-5679', issnPrint: '' }],
  ])('refuses an edit that %s on a locked journal', async (_, issns) => {
    const { deps, prisma } = setup();
    prisma.siteDoiContainer.findUnique.mockResolvedValue({
      ...saved,
      issn_electronic: '2049-3630',
    });
    prisma.doiRegistration.findMany.mockResolvedValue([{ status: 'REGISTERED' }]);
    expect(await updateJournal(deps, input(issns))).toMatchObject({
      ok: false,
      error: DOI_ERRORS.journalLocked,
    });
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('refuses an identity change once Crossref received a Journal Article that then failed', async () => {
    const { deps, prisma } = setup();
    prisma.siteDoiContainer.findUnique.mockResolvedValue(saved);
    prisma.doiRegistration.findMany.mockResolvedValue([{ status: 'FAILED' }]);
    expect(await updateJournal(deps, input({ doi: '10.69761/EM2' }))).toEqual({
      ok: false,
      status: 409,
      error: DOI_ERRORS.journalLocked,
    });
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('asks for Curvenote’s prefix without calling it the Site’s own', async () => {
    const { deps, prisma } = setup();
    prisma.siteDoiConfig.findUnique.mockResolvedValue(
      row({ mode: 'CURVENOTE_PREFIX', prefix: '10.62329', status: 'ACTIVE' }),
    );
    expect(await updateJournal(deps, input({ doi: '10.69761/EM' }))).toEqual({
      ok: false,
      status: 400,
      error: 'The journal DOI must start with 10.62329/.',
      field: 'doi',
    });
  });
});

function recheckRunsAfter(
  prisma: ReturnType<typeof setup>['prisma'],
  write: { mock: { invocationCallOrder: number[] } },
) {
  const recheck = prisma.doiRegistration.findMany.mock.invocationCallOrder.at(-1)!;
  return recheck > write.mock.invocationCallOrder[0];
}

describe('updateJournal by ISSN', () => {
  const coastal = {
    title: 'Coastal Ecology Letters',
    abbrevTitle: '',
    doi: '',
    issnElectronic: '2768-4512',
    issnPrint: '',
  };
  const issnJournal = JSON.stringify({
    message: {
      title: 'Coastal Ecology Letters',
      ISSN: ['2768-4512'],
      'issn-type': [{ type: 'electronic', value: '2768-4512' }],
    },
  });
  const titleDois = (...dois: string[]) =>
    JSON.stringify({ message: { items: dois.map((DOI) => ({ DOI })) } });

  function setupCoastal(...replies: Parameters<typeof fakeFetch>) {
    const ctx = setup(...replies);
    ctx.prisma.siteDoiConfig.findUnique.mockResolvedValue(
      row({ prefix: '10.55120', status: 'ACTIVE', role: 'cel' }),
    );
    return ctx;
  }

  test('saves the journal Crossref knows by its ISSN alone, with no DOI', async () => {
    const { deps, prisma } = setupCoastal(
      { status: 200, body: issnJournal },
      { status: 200, body: titleDois() },
    );
    expect(await updateJournal(deps, input(coastal))).toMatchObject({
      ok: true,
      info: 'Journal saved.',
    });
    expect(prisma.siteDoiContainer.upsert.mock.calls[0][0].create).toMatchObject({
      doi: null,
      issn_electronic: '2768-4512',
      crossref_known: true,
    });
  });

  test('matches Crossref’s ISSNs written without a hyphen', async () => {
    const unhyphenated = JSON.stringify({
      message: {
        title: 'Coastal Ecology Letters',
        ISSN: ['27684512'],
        'issn-type': [{ type: 'electronic', value: '27684512' }],
      },
    });
    const { deps, prisma } = setupCoastal(
      { status: 200, body: unhyphenated },
      { status: 200, body: titleDois() },
    );
    expect(await updateJournal(deps, input(coastal))).toMatchObject({ ok: true });
    expect(prisma.siteDoiContainer.upsert.mock.calls[0][0].create).toMatchObject({
      crossref_known: true,
    });
  });

  test('matches a journal whose ISSN Crossref lists without saying its type', async () => {
    const untyped = JSON.stringify({
      message: { title: 'Coastal Ecology Letters', ISSN: ['2768-4512'] },
    });
    const { deps } = setupCoastal(
      { status: 200, body: untyped },
      { status: 200, body: titleDois() },
    );
    expect(await updateJournal(deps, input(coastal))).toMatchObject({ ok: true });
  });

  test('matches the ISSNs Crossref’s card offers when Crossref also lists an untyped one', async () => {
    const extraIssn = JSON.stringify({
      message: {
        title: 'Coastal Ecology Letters',
        ISSN: ['2768-4512', '1234-5679'],
        'issn-type': [{ type: 'electronic', value: '2768-4512' }],
      },
    });
    const { deps, prisma } = setupCoastal(
      { status: 200, body: extraIssn },
      { status: 200, body: titleDois() },
    );
    expect(await updateJournal(deps, input(coastal))).toMatchObject({ ok: true });
    expect(prisma.siteDoiContainer.upsert.mock.calls[0][0].create).toMatchObject({
      crossref_known: true,
    });
  });

  test('saves Crossref’s card when Crossref lists one ISSN as both electronic and print', async () => {
    const sameIssnTwice = JSON.stringify({
      message: {
        title: 'Coastal Ecology Letters',
        ISSN: ['2768-4512'],
        'issn-type': [
          { type: 'electronic', value: '2768-4512' },
          { type: 'print', value: '2768-4512' },
        ],
      },
    });
    const { deps, prisma } = setupCoastal(
      { status: 200, body: sameIssnTwice },
      { status: 200, body: titleDois() },
      { status: 200, body: sameIssnTwice },
      { status: 200, body: titleDois() },
    );
    const searched = await searchSiteJournals(deps, { siteId: 'site-a', query: '2768-4512' });
    const card = searched.ok ? searched.matches?.[0] : undefined;
    expect(card).toMatchObject({ issnElectronic: '2768-4512', issnPrint: null });
    expect(await updateJournal(deps, input(coastal))).toMatchObject({ ok: true });
    expect(prisma.siteDoiContainer.upsert.mock.calls[0][0].create).toMatchObject({
      crossref_known: true,
    });
  });

  test('saves a journal whose ISSN Crossref does not know, as new', async () => {
    const { deps, prisma } = setupCoastal(notFound);
    expect(await updateJournal(deps, input(coastal))).toMatchObject({
      ok: true,
      info: 'Journal saved. Crossref will create it with its first article.',
    });
    expect(prisma.siteDoiContainer.upsert.mock.calls[0][0].create).toMatchObject({
      doi: null,
      crossref_known: false,
    });
  });

  test('offers the journal Crossref has when the typed DOI differs, saving nothing', async () => {
    const { deps, prisma } = setupCoastal(
      notFound,
      { status: 200, body: issnJournal },
      { status: 200, body: titleDois('10.55120/coastal-ecol') },
    );
    expect(await updateJournal(deps, input({ ...coastal, doi: '10.55120/cel' }))).toEqual({
      ok: false,
      status: 409,
      field: 'journalIds',
      error:
        'Crossref already has a journal with ISSN 2768-4512. Articles with this ISSN can only be registered in it, so this is the journal to use.',
      matches: [
        {
          title: 'Coastal Ecology Letters',
          doi: '10.55120/coastal-ecol',
          issnElectronic: '2768-4512',
          issnPrint: null,
          takenByOtherSite: false,
        },
      ],
    });
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('offers the journal Crossref has when the DOI was left empty but Crossref has one', async () => {
    const { deps } = setupCoastal(
      { status: 200, body: issnJournal },
      { status: 200, body: titleDois('10.55120/coastal-ecol') },
    );
    expect(await updateJournal(deps, input(coastal))).toMatchObject({
      ok: false,
      status: 409,
      matches: [{ doi: '10.55120/coastal-ecol' }],
    });
  });

  test('offers Crossref’s record when the title differs from it', async () => {
    const { deps } = setupCoastal(
      { status: 200, body: issnJournal },
      { status: 200, body: titleDois() },
    );
    expect(
      await updateJournal(deps, input({ ...coastal, title: 'Coastal Ecology Letter' })),
    ).toMatchObject({
      ok: false,
      status: 409,
      matches: [{ title: 'Coastal Ecology Letters', doi: null }],
    });
  });

  test('refuses a journal with neither an ISSN nor a DOI, without calling Crossref', async () => {
    const { deps, prisma, fetchMock } = setupCoastal();
    expect(await updateJournal(deps, input({ ...coastal, issnElectronic: '' }))).toEqual({
      ok: false,
      status: 400,
      field: 'journalIds',
      error: 'Add an ISSN or a journal DOI.',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('refuses an ISSN another Site already uses, without calling Crossref', async () => {
    const { deps, prisma, fetchMock } = setupCoastal();
    prisma.siteDoiContainer.findFirst.mockResolvedValue({ id: 'other' });
    expect(await updateJournal(deps, input(coastal))).toEqual({
      ok: false,
      status: 400,
      field: 'journalIds',
      error: 'This ISSN is already used by another Site.',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.siteDoiContainer.findFirst.mock.calls[0][0].where).toEqual({
      site_id: { not: 'site-a' },
      OR: [{ issn_electronic: { in: ['2768-4512'] } }, { issn_print: { in: ['2768-4512'] } }],
    });
  });

  test('refuses an ISSN another Site saved while Crossref was being asked', async () => {
    const { deps, prisma } = setupCoastal(
      { status: 200, body: issnJournal },
      { status: 200, body: titleDois() },
    );
    prisma.siteDoiContainer.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'other' });
    expect(await updateJournal(deps, input(coastal))).toEqual({
      ok: false,
      status: 400,
      field: 'journalIds',
      error: 'This ISSN is already used by another Site.',
    });
    expect(prisma.siteDoiContainer.upsert).not.toHaveBeenCalled();
  });

  test('answers 502 and saves nothing when Crossref is down', async () => {
    const { deps, prisma } = setupCoastal({ status: 503, body: '' });
    expect(await updateJournal(deps, input(coastal))).toMatchObject({ ok: false, status: 502 });
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('writes nothing when a journal without DOI is saved unchanged', async () => {
    const { deps, prisma, fetchMock } = setupCoastal();
    prisma.siteDoiContainer.findUnique.mockResolvedValue(
      journalRow({
        title: 'Coastal Ecology Letters',
        abbrev_title: null,
        doi: null,
        issn_electronic: '2768-4512',
        crossref_known: true,
      }),
    );
    expect(await updateJournal(deps, input(coastal))).toMatchObject({ ok: true });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(wroteNothing(prisma)).toBe(true);
  });
});

describe('updateJournal at the same time as a registration', () => {
  test('refuses an identity change when a Journal Article registers while it saves', async () => {
    const { deps, prisma } = setup(notFound);
    prisma.siteDoiContainer.findUnique.mockResolvedValue(saved);
    prisma.doiRegistration.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ status: 'REGISTERED' }]);
    expect(await updateJournal(deps, input({ doi: '10.69761/EM2' }))).toEqual({
      ok: false,
      status: 409,
      error: DOI_ERRORS.journalLocked,
    });
    expect(prisma.siteDoiContainer.upsert).toHaveBeenCalledTimes(1);
    expect(recheckRunsAfter(prisma, prisma.siteDoiContainer.upsert)).toBe(true);
    expect(prisma.activity.create).not.toHaveBeenCalled();
  });

  test('refuses as busy when a Journal Article starts submitting while it saves', async () => {
    const { deps, prisma } = setup(notFound);
    prisma.siteDoiContainer.findUnique.mockResolvedValue(saved);
    prisma.doiRegistration.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ status: 'SUBMITTING' }]);
    expect(await updateJournal(deps, input({ doi: '10.69761/EM2' }))).toEqual({
      ok: false,
      status: 409,
      error: DOI_ERRORS.journalBusy,
    });
    expect(recheckRunsAfter(prisma, prisma.siteDoiContainer.upsert)).toBe(true);
    expect(prisma.activity.create).not.toHaveBeenCalled();
  });

  test('re-checks registrations inside the transaction on a first save too', async () => {
    const { deps, prisma } = setup(notFound);
    prisma.doiRegistration.findMany.mockResolvedValue([{ status: 'REGISTERED' }]);
    expect(await updateJournal(deps, input())).toEqual({
      ok: false,
      status: 409,
      error: DOI_ERRORS.journalLocked,
    });
    expect(prisma.activity.create).not.toHaveBeenCalled();
  });
});

describe('removeJournal', () => {
  const removal = { siteId: 'site-a', actor: admin };

  test('removes the journal and logs it', async () => {
    const { deps, prisma } = setup();
    expect(await removeJournal(deps, removal)).toMatchObject({ ok: true });
    expect(prisma.siteDoiContainer.delete.mock.calls[0][0].where).toEqual({ site_id: 'site-a' });
    expect(prisma.activity.create.mock.calls[0][0].data.data).toMatchObject({
      action: 'remove-journal',
      journal: null,
    });
  });

  test('refuses once a Journal Article is registered', async () => {
    const { deps, prisma } = setup();
    prisma.doiRegistration.findMany.mockResolvedValue([{ status: 'REGISTERED' }]);
    expect(await removeJournal(deps, removal)).toEqual({
      ok: false,
      status: 409,
      error:
        "The Site type can't change once Crossref has received a Journal Article in this journal. Nothing was removed.",
    });
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('refuses once Crossref received a Journal Article that then failed', async () => {
    const { deps, prisma } = setup();
    prisma.doiRegistration.findMany.mockResolvedValue([{ status: 'FAILED' }]);
    expect(await removeJournal(deps, removal)).toMatchObject({
      status: 409,
      error: DOI_ERRORS.journalRemoveLocked,
    });
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('refuses while a Journal Article is submitting', async () => {
    const { deps, prisma } = setup();
    prisma.doiRegistration.findMany.mockResolvedValue([{ status: 'SUBMITTING' }]);
    expect(await removeJournal(deps, removal)).toEqual({
      ok: false,
      status: 409,
      error: DOI_ERRORS.journalRemoveBusy,
    });
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('is stale when the journal is already gone', async () => {
    const { deps, prisma } = setup();
    prisma.siteDoiContainer.delete.mockRejectedValue({ code: 'P2025' });
    expect(await removeJournal(deps, removal)).toMatchObject({ ok: false, status: 409 });
  });

  test('refuses while a Kind is mapped to Journal Article, naming it', async () => {
    const { deps, prisma } = setup();
    prisma.submissionKind.findMany.mockResolvedValue([
      {
        id: 'k1',
        name: 'computational',
        content: { title: 'Computational Article' },
        doi_content_type: 'JOURNAL_ARTICLE',
      },
      { id: 'k2', name: 'preprint', content: { title: 'Preprint' }, doi_content_type: 'PREPRINT' },
    ]);
    expect(await removeJournal(deps, removal)).toEqual({
      ok: false,
      status: 409,
      error: 'Map these Kinds to another type first: Computational Article. Nothing was removed.',
    });
    expect(wroteNothing(prisma)).toBe(true);
  });

  test('refuses when a Journal Article registers while it removes', async () => {
    const { deps, prisma } = setup();
    prisma.doiRegistration.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ status: 'REGISTERED' }]);
    expect(await removeJournal(deps, removal)).toMatchObject({
      ok: false,
      status: 409,
      error: DOI_ERRORS.journalRemoveLocked,
    });
    expect(prisma.siteDoiContainer.delete).toHaveBeenCalledTimes(1);
    expect(recheckRunsAfter(prisma, prisma.siteDoiContainer.delete)).toBe(true);
    expect(prisma.activity.create).not.toHaveBeenCalled();
  });

  test('refuses as busy when a Journal Article starts submitting while it removes', async () => {
    const { deps, prisma } = setup();
    prisma.doiRegistration.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ status: 'SUBMITTING' }]);
    expect(await removeJournal(deps, removal)).toMatchObject({
      ok: false,
      status: 409,
      error: DOI_ERRORS.journalRemoveBusy,
    });
    expect(recheckRunsAfter(prisma, prisma.siteDoiContainer.delete)).toBe(true);
    expect(prisma.activity.create).not.toHaveBeenCalled();
  });
});
