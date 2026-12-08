import { DOI_CONTENT_TYPE } from '@curvenote/scms-core';
import { kindTitle } from '../kinds.utils.js';
import { sameDoi } from '../crossref/doi.js';
import { normalizeIssn } from '../crossref/issn.js';
import { DoiWriteRefused, commitDoiWrite, dbGetDoiConfig, toDTO } from './db.server.js';
import type { DoiConfigRow } from './db.server.js';
import {
  DOI_ERRORS,
  STALE,
  journalIssnKnown,
  journalIssnMismatch,
  journalRemoveKindsMapped,
  journalTitleMismatch,
} from './errors.js';
import { dbGetSiteKinds } from '../kinds.db.server.js';
import {
  dbDeleteJournal,
  dbGetJournal,
  dbJournalRegistrationState,
  dbJournalTakenByOtherSite,
  dbUpsertJournal,
} from './journal.db.server.js';
import type { JournalIdTaken, JournalRegistrationState } from './journal.db.server.js';
import {
  fetchCrossrefJournal,
  fetchCrossrefJournalsByIssn,
  invalidJournal,
  issnSet,
  parseJournalDoi,
} from './journal.lookup.server.js';
import { journalMatches } from './journal.match.server.js';
import type {
  CrossrefJournalDTO,
  DoiActor,
  DoiDeps,
  DoiFailure,
  DoiResult,
  JournalField,
  JournalSnapshot,
  SiteJournalDTO,
} from './types.js';

const MAX_TITLE = 255;
const MAX_ABBREV_TITLE = 150;

const REFUSALS = {
  edit: { locked: DOI_ERRORS.journalLocked, submitting: DOI_ERRORS.journalBusy },
  remove: { locked: DOI_ERRORS.journalRemoveLocked, submitting: DOI_ERRORS.journalRemoveBusy },
} as const;

function refusal(write: keyof typeof REFUSALS, state: JournalRegistrationState): DoiFailure {
  return { ok: false, status: 409, error: REFUSALS[write][state] };
}

function takenRefusal(taken: JournalIdTaken): DoiFailure {
  if (taken === 'doi') {
    return invalidJournal('doi', DOI_ERRORS.journalDoiTaken);
  }
  return invalidJournal('journalIds', DOI_ERRORS.journalIssnTaken);
}

export type UpdateJournalInput = {
  siteId: string;
  actor: DoiActor;
  title: string;
  abbrevTitle: string;
  doi: string;
  issnElectronic: string;
  issnPrint: string;
};

/** Empty is "no ISSN"; anything else must be a valid ISSN. */
function parseIssn(raw: string): string | null | undefined {
  const trimmed = raw.trim();
  return trimmed ? (normalizeIssn(trimmed) ?? undefined) : null;
}

function parse(
  input: UpdateJournalInput,
  config: Pick<DoiConfigRow, 'prefix' | 'mode'>,
): JournalSnapshot | DoiFailure {
  const title = input.title.trim();
  if (!title) {
    return invalidJournal('title', DOI_ERRORS.journalTitleMissing);
  }
  if (title.length > MAX_TITLE) {
    return invalidJournal('title', DOI_ERRORS.journalTitleTooLong);
  }
  const abbrevTitle = input.abbrevTitle.trim() || null;
  if (abbrevTitle && abbrevTitle.length > MAX_ABBREV_TITLE) {
    return invalidJournal('abbrevTitle', DOI_ERRORS.journalAbbrevTooLong);
  }
  const doi = input.doi.trim() ? parseJournalDoi(input.doi, config) : null;
  if (doi !== null && typeof doi !== 'string') {
    return doi;
  }
  const issnElectronic = parseIssn(input.issnElectronic);
  if (issnElectronic === undefined) {
    return invalidJournal('issnElectronic', DOI_ERRORS.issnFormat);
  }
  const issnPrint = parseIssn(input.issnPrint);
  if (issnPrint === undefined) {
    return invalidJournal('issnPrint', DOI_ERRORS.issnFormat);
  }
  if (issnElectronic && issnElectronic === issnPrint) {
    return invalidJournal('issnPrint', DOI_ERRORS.issnSame);
  }
  if (!doi && !issnElectronic && !issnPrint) {
    return invalidJournal('journalIds', DOI_ERRORS.journalIdsMissing);
  }
  return { title, abbrevTitle, doi, issnElectronic, issnPrint };
}

function isFailure(value: JournalSnapshot | DoiFailure): value is DoiFailure {
  return 'ok' in value;
}

/** Two journal DOIs, either of which may be missing, name the same journal. */
function sameJournalDoi(a: string | null, b: string | null): boolean {
  if (a === null || b === null) {
    return a === b;
  }
  return sameDoi(a, b);
}

/** Title, DOI and ISSNs are what Crossref matches every deposit against. */
function sameIdentity(saved: SiteJournalDTO, next: JournalSnapshot): boolean {
  return (
    saved.title === next.title &&
    sameJournalDoi(saved.doi, next.doi) &&
    saved.issnElectronic === next.issnElectronic &&
    saved.issnPrint === next.issnPrint
  );
}

/** The field to point at: an ISSN Crossref doesn't have, else the empty one Crossref has a value for. */
function issnMismatchField(journal: JournalSnapshot, crossref: string[]): JournalField | null {
  if (crossref.join() === issnSet(journal).join()) {
    return null;
  }
  if (journal.issnElectronic && !crossref.includes(journal.issnElectronic)) {
    return 'issnElectronic';
  }
  if (journal.issnPrint && !crossref.includes(journal.issnPrint)) {
    return 'issnPrint';
  }
  return journal.issnElectronic ? 'issnPrint' : 'issnElectronic';
}

function unchanged(saved: SiteJournalDTO, next: JournalSnapshot): boolean {
  return (
    saved.title === next.title &&
    saved.doi === next.doi &&
    saved.abbrevTitle === next.abbrevTitle &&
    saved.issnElectronic === next.issnElectronic &&
    saved.issnPrint === next.issnPrint
  );
}

type CrossrefCheck = { ok: true; known: boolean } | DoiFailure;

/** The save is one of Crossref's records for the ISSN: same title, ISSNs, and DOI or none. */
function isCrossrefRecord(journal: JournalSnapshot, records: CrossrefJournalDTO[]): boolean {
  return records.some(
    (record) =>
      journal.title === record.title &&
      issnSet(journal).join() === issnSet(record).join() &&
      sameJournalDoi(journal.doi, record.doi),
  );
}

/**
 * An ISSN Crossref already has names its journal: the save must be one of Crossref's records for
 * it, or the dialog offers those records instead.
 */
async function checkIssnAgainstCrossref(
  deps: DoiDeps,
  config: DoiConfigRow,
  journal: JournalSnapshot,
): Promise<CrossrefCheck> {
  for (const issn of issnSet(journal)) {
    const records = await fetchCrossrefJournalsByIssn(deps, issn);
    if (!Array.isArray(records)) {
      return records;
    }
    if (records.length === 0) {
      continue;
    }
    if (isCrossrefRecord(journal, records)) {
      return { ok: true, known: true };
    }
    const matches = await journalMatches(deps, config, records);
    return { ...invalidJournal('journalIds', journalIssnKnown(issn)), status: 409, matches };
  }
  return { ok: true, known: false };
}

/** A journal Crossref already has must be entered exactly as Crossref has it. */
async function checkAgainstCrossref(
  deps: DoiDeps,
  config: DoiConfigRow,
  journal: JournalSnapshot,
): Promise<CrossrefCheck> {
  const found = journal.doi ? await fetchCrossrefJournal(deps, journal.doi) : null;
  if (found && 'ok' in found) {
    return found;
  }
  if (!found) {
    return checkIssnAgainstCrossref(deps, config, journal);
  }
  if (found.title !== journal.title) {
    return invalidJournal('title', journalTitleMismatch(found.title));
  }
  const crossrefIssns = issnSet(found);
  const field = issnMismatchField(journal, crossrefIssns);
  if (field) {
    return invalidJournal(field, journalIssnMismatch(crossrefIssns));
  }
  return { ok: true, known: true };
}

/**
 * The Site's journal, as Crossref will receive it with every Journal Article. Any site admin can
 * save it once the Site has a DOI setup whose prefix may register journals.
 */
export async function updateJournal(deps: DoiDeps, input: UpdateJournalInput): Promise<DoiResult> {
  const config = await dbGetDoiConfig(deps.prisma, input.siteId);
  if (!config) {
    return STALE;
  }
  const journal = parse(input, config);
  if (isFailure(journal)) {
    return journal;
  }
  const saved = await dbGetJournal(deps.prisma, input.siteId);
  if (saved && unchanged(saved, journal)) {
    return { ok: true, config: toDTO(config), info: 'Journal saved.' };
  }
  const identityChanged = !saved || !sameIdentity(saved, journal);
  if (saved && identityChanged) {
    const state = await dbJournalRegistrationState(deps.prisma, input.siteId);
    if (state) {
      return refusal('edit', state);
    }
  }
  const doiChanged = !saved || !sameJournalDoi(saved.doi, journal.doi);
  const issns = issnSet(journal);
  const issnsChanged = !saved || issns.join() !== issnSet(saved).join();
  const newIds = { doi: doiChanged ? journal.doi : null, issns: issnsChanged ? issns : [] };
  const taken = await dbJournalTakenByOtherSite(deps.prisma, input.siteId, newIds);
  if (taken) {
    return takenRefusal(taken);
  }
  let known = saved?.crossrefKnown ?? false;
  if (identityChanged) {
    const checked = await checkAgainstCrossref(deps, config, journal);
    if (!checked.ok) {
      return checked;
    }
    known = checked.known;
  }
  const result = await commitDoiWrite(
    deps,
    {
      siteId: input.siteId,
      actor: input.actor,
      action: 'update-journal',
      onUnique: STALE,
      journal,
    },
    async (tx) => {
      const takenSince = await dbJournalTakenByOtherSite(tx, input.siteId, newIds);
      if (takenSince) {
        throw new DoiWriteRefused(takenRefusal(takenSince));
      }
      await dbUpsertJournal(tx, input.siteId, journal, known);
      const state = identityChanged && (await dbJournalRegistrationState(tx, input.siteId));
      if (state) {
        throw new DoiWriteRefused(refusal('edit', state));
      }
      return config;
    },
  );
  if (!result.ok) {
    return result;
  }
  return {
    ...result,
    info:
      identityChanged && !known
        ? 'Journal saved. Crossref will create it with its first article.'
        : 'Journal saved.',
  };
}

export type RemoveJournalInput = { siteId: string; actor: DoiActor };

/** Back to a General Site. Only while the journal is not locked and no Kind is mapped to Journal Article. */
export async function removeJournal(deps: DoiDeps, input: RemoveJournalInput): Promise<DoiResult> {
  const config = await dbGetDoiConfig(deps.prisma, input.siteId);
  if (!config) {
    return STALE;
  }
  const state = await dbJournalRegistrationState(deps.prisma, input.siteId);
  if (state) {
    return refusal('remove', state);
  }
  const journalKinds = (await dbGetSiteKinds(deps.prisma, input.siteId)).filter(
    (kind) => kind.doi_content_type === DOI_CONTENT_TYPE.JOURNAL_ARTICLE,
  );
  if (journalKinds.length > 0) {
    return { ok: false, status: 409, error: journalRemoveKindsMapped(journalKinds.map(kindTitle)) };
  }
  return commitDoiWrite(
    deps,
    {
      siteId: input.siteId,
      actor: input.actor,
      action: 'remove-journal',
      onUnique: STALE,
      journal: null,
    },
    async (tx) => {
      await dbDeleteJournal(tx, input.siteId);
      const racing = await dbJournalRegistrationState(tx, input.siteId);
      if (racing) {
        throw new DoiWriteRefused(refusal('remove', racing));
      }
      return config;
    },
  );
}
