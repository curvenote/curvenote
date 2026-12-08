import { uuidv7 } from 'uuidv7';
import { DOI_CONTENT_TYPE, DOI_REGISTRATION_STATUS } from '@curvenote/scms-core';
import { SITE_DOI_CONTAINER_TYPE } from './types.js';
import type { DoiDeps, DoiTx, JournalSnapshot, SiteJournalDTO } from './types.js';

type Reader = Pick<DoiDeps['prisma'], 'siteDoiContainer'> | DoiTx;

export async function dbGetJournal(client: Reader, siteId: string): Promise<SiteJournalDTO | null> {
  const row = await client.siteDoiContainer.findUnique({
    where: { site_id: siteId, type: SITE_DOI_CONTAINER_TYPE.JOURNAL },
    select: {
      title: true,
      abbrev_title: true,
      doi: true,
      issn_electronic: true,
      issn_print: true,
      crossref_known: true,
    },
  });
  if (!row) {
    return null;
  }
  return {
    title: row.title,
    abbrevTitle: row.abbrev_title,
    doi: row.doi,
    issnElectronic: row.issn_electronic,
    issnPrint: row.issn_print,
    crossrefKnown: row.crossref_known,
  };
}

/**
 * A concurrent first save hits the `site_id` unique, and a DOI another Site saved meanwhile hits
 * the DOI unique (both P2002); commitDoiWrite answers them as stale and the reload shows the DOI
 * error.
 */
export async function dbUpsertJournal(
  tx: DoiTx,
  siteId: string,
  input: JournalSnapshot,
  crossrefKnown: boolean,
) {
  const timestamp = new Date().toISOString();
  const columns = {
    title: input.title,
    abbrev_title: input.abbrevTitle,
    doi: input.doi,
    issn_electronic: input.issnElectronic,
    issn_print: input.issnPrint,
    crossref_known: crossrefKnown,
  };
  await tx.siteDoiContainer.upsert({
    where: { site_id: siteId },
    create: {
      id: uuidv7(),
      date_created: timestamp,
      date_modified: timestamp,
      site: { connect: { id: siteId } },
      type: SITE_DOI_CONTAINER_TYPE.JOURNAL,
      ...columns,
    },
    update: { ...columns, date_modified: timestamp },
    select: { id: true },
  });
}

/** A journal already removed throws P2025, which commitDoiWrite answers as stale. */
export async function dbDeleteJournal(tx: DoiTx, siteId: string) {
  await tx.siteDoiContainer.delete({ where: { site_id: siteId }, select: { id: true } });
}

/** A journal DOI names one Crossref title record, so it belongs to one Site. */
export async function dbJournalDoiUsedByOtherSite(
  client: Pick<DoiDeps['prisma'], 'siteDoiContainer'>,
  siteId: string,
  doi: string,
) {
  const found = await client.siteDoiContainer.findFirst({
    where: { site_id: { not: siteId }, doi: { equals: doi, mode: 'insensitive' } },
    select: { id: true },
  });
  return found !== null;
}

/** An ISSN names one journal, so it belongs to one Site, whichever column holds it. */
async function dbJournalIssnUsedByOtherSite(
  client: Pick<DoiDeps['prisma'], 'siteDoiContainer'>,
  siteId: string,
  issns: string[],
) {
  const found = await client.siteDoiContainer.findFirst({
    where: {
      site_id: { not: siteId },
      OR: [{ issn_electronic: { in: issns } }, { issn_print: { in: issns } }],
    },
    select: { id: true },
  });
  return found !== null;
}

export type JournalIdTaken = 'doi' | 'issn';

/** The identifier of this journal that another Site already holds, DOI first; null when none. */
export async function dbJournalTakenByOtherSite(
  client: Pick<DoiDeps['prisma'], 'siteDoiContainer'>,
  siteId: string,
  journal: { doi: string | null; issns: string[] },
): Promise<JournalIdTaken | null> {
  if (journal.doi && (await dbJournalDoiUsedByOtherSite(client, siteId, journal.doi))) {
    return 'doi';
  }
  if (
    journal.issns.length > 0 &&
    (await dbJournalIssnUsedByOtherSite(client, siteId, journal.issns))
  ) {
    return 'issn';
  }
  return null;
}

export type JournalRegistrationState = 'locked' | 'submitting';

/** A deposit Crossref received may have created the journal, even though its article failed. */
export const FAILED_AFTER_CROSSREF_RECEIVED = {
  status: DOI_REGISTRATION_STATUS.FAILED,
  attempts: { some: { received_at: { not: null } } },
};

/**
 * Locked once Crossref may have created the journal: a REGISTERED Journal Article, or a FAILED one
 * Crossref received. SUBMITTING: a first deposit may still create it.
 */
export async function dbJournalRegistrationState(
  client: Pick<DoiDeps['prisma'], 'doiRegistration'> | DoiTx,
  siteId: string,
): Promise<JournalRegistrationState | null> {
  const live = await client.doiRegistration.findMany({
    where: {
      site_id: siteId,
      content_type: DOI_CONTENT_TYPE.JOURNAL_ARTICLE,
      OR: [
        {
          status: {
            in: [DOI_REGISTRATION_STATUS.REGISTERED, DOI_REGISTRATION_STATUS.SUBMITTING],
          },
        },
        FAILED_AFTER_CROSSREF_RECEIVED,
      ],
    },
    distinct: ['status'],
    select: { status: true },
  });
  if (live.some((row) => row.status !== DOI_REGISTRATION_STATUS.SUBMITTING)) {
    return 'locked';
  }
  return live.length > 0 ? 'submitting' : null;
}
