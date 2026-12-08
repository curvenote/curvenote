import type { FetcherWithComponents } from 'react-router';
import { sameDoi } from '../../backend/crossref/doi.js';
import type {
  CrossrefJournalDTO,
  JournalField,
  JournalMatchDTO,
  SiteJournalDTO,
} from '../../backend/doi/types.js';
import type { DoiActionData } from './doi.utils.js';

export type JournalPath = 'registered' | 'new';

export type JournalDraft = Record<JournalField, string>;

/** What the search carries into the new-journal form: a typed DOI or ISSN. */
export type JournalPrefill = Partial<Pick<JournalDraft, 'doi' | 'issnElectronic'>>;

/** A journal's identity in the dialog: its DOI, or its ISSN when it has none. */
export function journalKey(
  journal: Pick<CrossrefJournalDTO, 'doi' | 'issnElectronic' | 'issnPrint'>,
): string {
  return journal.doi ?? journal.issnElectronic ?? journal.issnPrint ?? '';
}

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

export type SearchStatus =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'results'; matches: JournalMatchDTO[] }
  | { kind: 'invalid' | 'unavailable'; message: string };

export function searchStatus({
  busy,
  data,
}: {
  busy: boolean;
  data: DoiActionData | undefined;
}): SearchStatus {
  if (busy) {
    return { kind: 'loading' };
  }
  if (data?.error) {
    return { kind: data.field ? 'invalid' : 'unavailable', message: data.error };
  }
  if (data?.matches) {
    return { kind: 'results', matches: data.matches };
  }
  return { kind: 'idle' };
}

export function withSavedJournal(
  matches: JournalMatchDTO[],
  journal: SiteJournalDTO | null,
): JournalMatchDTO[] {
  if (!journal?.crossrefKnown || matches.some((m) => sameDoi(journalKey(m), journalKey(journal)))) {
    return matches;
  }
  const { title, doi, issnElectronic, issnPrint } = journal;
  return [{ title, doi, issnElectronic, issnPrint, takenByOtherSite: false }, ...matches];
}

export function issnSummary(journal: Pick<CrossrefJournalDTO, 'issnElectronic' | 'issnPrint'>) {
  const issns = [
    journal.issnElectronic && `${journal.issnElectronic} (electronic)`,
    journal.issnPrint && `${journal.issnPrint} (print)`,
  ].filter(Boolean);
  if (issns.length === 0) {
    return null;
  }
  return `ISSN ${issns.join(' · ')}`;
}

/** Resetting a fetcher in flight aborts its request on the client, losing its result. */
export function resetWhenIdle(fetcher: Pick<FetcherWithComponents<unknown>, 'state' | 'reset'>) {
  if (fetcher.state === 'idle') {
    fetcher.reset();
  }
}
