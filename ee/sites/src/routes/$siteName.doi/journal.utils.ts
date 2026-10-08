import type { FetcherWithComponents } from 'react-router';
import { normalizeDoi, sameDoi } from '../../backend/crossref/doi.js';
import { journalNotAtCrossref } from '../../backend/doi/errors.js';
import type { CrossrefJournalDTO, JournalField, SiteJournalDTO } from '../../backend/doi/types.js';
import type { DoiActionData } from './doi.utils.js';

export type JournalPath = 'registered' | 'new';

export type JournalDraft = Record<JournalField, string>;

export function draftFromJournal(journal: SiteJournalDTO | null): JournalDraft {
  return {
    title: journal?.title ?? '',
    abbrevTitle: journal?.abbrevTitle ?? '',
    doi: journal?.doi ?? '',
    issnElectronic: journal?.issnElectronic ?? '',
    issnPrint: journal?.issnPrint ?? '',
  };
}

export function isJournalDraftDirty(journal: SiteJournalDTO | null, draft: JournalDraft): boolean {
  const saved = draftFromJournal(journal);
  return (Object.keys(saved) as JournalField[]).some(
    (field) => saved[field] !== draft[field].trim(),
  );
}

/** A journal saved from Crossref's record, shown again as the lookup's answer. */
export function savedAsFound(journal: SiteJournalDTO | null): CrossrefJournalDTO | null {
  if (!journal?.crossrefKnown) {
    return null;
  }
  const { title, doi, issnElectronic, issnPrint } = journal;
  return { title, doi, issnElectronic, issnPrint };
}

export function initialJournalPath(journal: SiteJournalDTO | null): JournalPath {
  return journal && !journal.crossrefKnown ? 'new' : 'registered';
}

/** The found journal only while the DOI field still names it. */
export function foundForField(
  found: CrossrefJournalDTO | null,
  doiField: string,
): CrossrefJournalDTO | null {
  const typed = normalizeDoi(doiField);
  return found && typed && sameDoi(typed, found.doi) ? found : null;
}

export type LookupStatus =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'found'; journal: CrossrefJournalDTO }
  | { kind: 'missing'; message: string }
  | { kind: 'invalid'; message: string }
  | { kind: 'unavailable'; message: string };

/** `submitted` is the DOI field as it was sent; an answer about another DOI is not shown. */
export function lookupStatus({
  busy,
  data,
  submitted,
  doiField,
  journal,
}: {
  busy: boolean;
  data: DoiActionData | undefined;
  submitted: string | null;
  doiField: string;
  journal: SiteJournalDTO | null;
}): LookupStatus {
  if (busy) {
    return { kind: 'loading' };
  }
  if (!data || (!data.error && data.found === undefined)) {
    const saved = foundForField(savedAsFound(journal), doiField);
    return saved ? { kind: 'found', journal: saved } : { kind: 'idle' };
  }
  if (data.found) {
    const found = foundForField(data.found, doiField);
    return found ? { kind: 'found', journal: found } : { kind: 'idle' };
  }
  if (submitted?.trim() !== doiField.trim()) {
    return { kind: 'idle' };
  }
  if (data.error) {
    return { kind: data.field ? 'invalid' : 'unavailable', message: data.error };
  }
  return { kind: 'missing', message: journalNotAtCrossref(normalizeDoi(doiField) ?? doiField) };
}

/** Resetting a fetcher in flight aborts its request on the client, losing its result. */
export function resetWhenIdle(fetcher: Pick<FetcherWithComponents<unknown>, 'state' | 'reset'>) {
  if (fetcher.state === 'idle') {
    fetcher.reset();
  }
}
