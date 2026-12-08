// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';

vi.mock('@curvenote/scms-db', () => ({ ActivityType: {} }));

import { makeDeps } from './testing.js';
import {
  dbDeleteJournal,
  dbGetJournal,
  dbJournalDoiUsedByOtherSite,
  dbJournalRegistrationState,
  dbJournalTakenByOtherSite,
  dbUpsertJournal,
} from './journal.db.server.js';

const input = {
  title: 'Elemental Microscopy',
  abbrevTitle: 'EM',
  doi: '10.69761/EM',
  issnElectronic: null,
  issnPrint: null,
};

describe('journal data layer', () => {
  test('maps the row to the card DTO', async () => {
    const { deps, prisma } = makeDeps();
    prisma.siteDoiContainer.findUnique.mockResolvedValue({
      title: 'Elemental Microscopy',
      abbrev_title: 'EM',
      doi: '10.69761/EM',
      issn_electronic: null,
      issn_print: null,
      crossref_known: true,
    });
    expect(await dbGetJournal(deps.prisma, 'site-a')).toEqual({
      ...input,
      crossrefKnown: true,
    });
  });

  test('creates the journal, or updates the Site’s one, by site_id', async () => {
    const { deps, prisma } = makeDeps();
    await dbUpsertJournal(deps.prisma as never, 'site-a', input, true);
    const call = prisma.siteDoiContainer.upsert.mock.calls[0][0];
    expect(call.where).toEqual({ site_id: 'site-a' });
    expect(call.create).toMatchObject({
      site: { connect: { id: 'site-a' } },
      type: 'JOURNAL',
      title: 'Elemental Microscopy',
      abbrev_title: 'EM',
      doi: '10.69761/EM',
      crossref_known: true,
    });
    expect(call.update).toMatchObject({ title: 'Elemental Microscopy', crossref_known: true });
    expect(call.update).not.toHaveProperty('occ');
  });

  test('deletes the Site’s journal', async () => {
    const { deps, prisma } = makeDeps();
    await dbDeleteJournal(deps.prisma as never, 'site-a');
    expect(prisma.siteDoiContainer.delete.mock.calls[0][0].where).toEqual({ site_id: 'site-a' });
  });

  test('asks about live Journal Article registrations and failed ones Crossref received', async () => {
    const { deps, prisma } = makeDeps();
    await dbJournalRegistrationState(deps.prisma, 'site-a');
    const call = prisma.doiRegistration.findMany.mock.calls[0][0];
    expect(call.where).toEqual({
      site_id: 'site-a',
      content_type: 'JOURNAL_ARTICLE',
      OR: [
        { status: { in: ['REGISTERED', 'SUBMITTING'] } },
        { status: 'FAILED', attempts: { some: { received_at: { not: null } } } },
      ],
    });
    expect(call.distinct).toEqual(['status']);
  });

  test.each([
    [['REGISTERED'], 'locked'],
    [['FAILED'], 'locked'],
    [['SUBMITTING'], 'submitting'],
    [['SUBMITTING', 'REGISTERED'], 'locked'],
    [['SUBMITTING', 'FAILED'], 'locked'],
  ])('answers %j as %s', async (statuses, expected) => {
    const { deps, prisma } = makeDeps();
    prisma.doiRegistration.findMany.mockResolvedValue(statuses.map((status) => ({ status })));
    expect(await dbJournalRegistrationState(deps.prisma, 'site-a')).toBe(expected);
  });

  test('answers null when no registration is live', async () => {
    const { deps, prisma } = makeDeps();
    prisma.doiRegistration.findMany.mockResolvedValue([]);
    expect(await dbJournalRegistrationState(deps.prisma, 'site-a')).toBeNull();
  });

  test('finds the journal DOI on another Site, ignoring case', async () => {
    const { deps, prisma } = makeDeps();
    prisma.siteDoiContainer.findFirst.mockResolvedValue({ id: 'journal-b' });
    expect(await dbJournalDoiUsedByOtherSite(deps.prisma, 'site-a', '10.69761/EM')).toBe(true);
    expect(prisma.siteDoiContainer.findFirst.mock.calls[0][0].where).toEqual({
      site_id: { not: 'site-a' },
      doi: { equals: '10.69761/EM', mode: 'insensitive' },
    });
  });

  test('answers the DOI first when another Site holds the journal', async () => {
    const { deps, prisma } = makeDeps();
    prisma.siteDoiContainer.findFirst.mockResolvedValue({ id: 'journal-b' });
    const journal = { doi: '10.69761/EM', issns: ['2049-3630'] };
    expect(await dbJournalTakenByOtherSite(deps.prisma, 'site-a', journal)).toBe('doi');
    expect(prisma.siteDoiContainer.findFirst).toHaveBeenCalledOnce();
  });

  test('answers an ISSN another Site holds in either column', async () => {
    const { deps, prisma } = makeDeps();
    prisma.siteDoiContainer.findFirst.mockImplementation(async ({ where }) =>
      where.OR ? { id: 'journal-b' } : null,
    );
    const journal = { doi: '10.69761/EM', issns: ['2049-3630'] };
    expect(await dbJournalTakenByOtherSite(deps.prisma, 'site-a', journal)).toBe('issn');
    expect(prisma.siteDoiContainer.findFirst.mock.calls[1][0].where).toEqual({
      site_id: { not: 'site-a' },
      OR: [{ issn_electronic: { in: ['2049-3630'] } }, { issn_print: { in: ['2049-3630'] } }],
    });
  });

  test('asks nothing for a journal without DOI or ISSNs to check', async () => {
    const { deps, prisma } = makeDeps();
    const journal = { doi: null, issns: [] };
    expect(await dbJournalTakenByOtherSite(deps.prisma, 'site-a', journal)).toBeNull();
    expect(prisma.siteDoiContainer.findFirst).not.toHaveBeenCalled();
  });

  test('reads only the JOURNAL container', async () => {
    const { deps, prisma } = makeDeps();
    await dbGetJournal(deps.prisma, 'site-a');
    expect(prisma.siteDoiContainer.findUnique.mock.calls[0][0].where).toEqual({
      site_id: 'site-a',
      type: 'JOURNAL',
    });
  });
});
