import { SITE_DOI_CONFIG_MODE } from '@curvenote/scms-core';
import { doiPrefix, normalizeDoi } from '../crossref/doi.js';
import { CrossrefError } from '../crossref/client.server.js';
import { lookupJournal, lookupJournalByIssn } from '../crossref/journal.server.js';
import type { CrossrefWork } from '../crossref/journal.server.js';
import type { DoiConfigRow } from './db.server.js';
import { DOI_ERRORS, journalDoiNotAJournal, journalDoiPrefixMismatch } from './errors.js';
import type { CrossrefJournalDTO, DoiDeps, DoiFailure, JournalErrorField } from './types.js';

export function invalidJournal(field: JournalErrorField, error: string): DoiFailure {
  return { ok: false, status: 400, error, field };
}

export function parseJournalDoi(
  raw: string,
  config: Pick<DoiConfigRow, 'prefix' | 'mode'>,
): string | DoiFailure {
  const doi = normalizeDoi(raw);
  if (!doi) {
    return invalidJournal('doi', DOI_ERRORS.journalDoiFormat);
  }
  if (doiPrefix(doi) !== config.prefix) {
    return invalidJournal(
      'doi',
      journalDoiPrefixMismatch(
        config.prefix,
        config.mode === SITE_DOI_CONFIG_MODE.CURVENOTE_PREFIX,
      ),
    );
  }
  return doi;
}

type CrossrefOpts = { fetch: DoiDeps['fetch']; contactEmail: string };

/** Runs a Crossref read; Crossref being down or answering oddly becomes a 502 failure. */
export async function withCrossref<T>(
  deps: DoiDeps,
  read: (opts: CrossrefOpts) => Promise<T>,
): Promise<T | DoiFailure> {
  try {
    return await read({ fetch: deps.fetch, contactEmail: deps.creds.depositorEmail });
  } catch (e) {
    if (e instanceof CrossrefError) {
      return { ok: false, status: 502, error: DOI_ERRORS.crossrefUnavailable };
    }
    throw e;
  }
}

/** Crossref's public record of a journal; null when Crossref does not know the DOI. */
export async function fetchCrossrefJournal(
  deps: DoiDeps,
  doi: string,
): Promise<CrossrefWork | null | DoiFailure> {
  const found = await withCrossref(deps, (opts) => lookupJournal(doi, opts));
  if (found && 'ok' in found) {
    return found;
  }
  if (found && found.type !== 'journal') {
    return invalidJournal('doi', journalDoiNotAJournal(found.type));
  }
  return found;
}

/** Crossref's records for an ISSN: one per journal DOI, or one without DOI when it has none. */
export async function fetchCrossrefJournalsByIssn(
  deps: DoiDeps,
  issn: string,
): Promise<CrossrefJournalDTO[] | DoiFailure> {
  const found = await withCrossref(deps, (opts) => lookupJournalByIssn(issn, opts));
  if (found === null) {
    return [];
  }
  if ('ok' in found) {
    return found;
  }
  const { title, dois, issnElectronic, issnPrint } = found;
  if (dois.length === 0) {
    return [{ title, doi: null, issnElectronic, issnPrint }];
  }
  return dois.map((doi) => ({ title, doi, issnElectronic, issnPrint }));
}

export const issnSet = (journal: Pick<CrossrefJournalDTO, 'issnElectronic' | 'issnPrint'>) =>
  [journal.issnElectronic, journal.issnPrint].filter((issn): issn is string => !!issn).sort();
