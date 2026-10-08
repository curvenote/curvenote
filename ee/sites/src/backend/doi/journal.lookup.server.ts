import { SITE_DOI_CONFIG_MODE } from '@curvenote/scms-core';
import { doiPrefix, normalizeDoi } from '../crossref/doi.js';
import { CrossrefError } from '../crossref/client.server.js';
import { lookupJournal } from '../crossref/journal.server.js';
import type { CrossrefWork } from '../crossref/journal.server.js';
import { dbGetDoiConfig } from './db.server.js';
import type { DoiConfigRow } from './db.server.js';
import { DOI_ERRORS, STALE, journalDoiNotAJournal, journalDoiPrefixMismatch } from './errors.js';
import { dbJournalDoiUsedByOtherSite } from './journal.db.server.js';
import type { DoiDeps, DoiFailure, DoiResult, JournalField } from './types.js';

export type LookupJournalInput = { siteId: string; doi: string };

export function invalidJournal(field: JournalField, error: string): DoiFailure {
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

/** Crossref's public record of a journal; null when Crossref does not know the DOI. */
export async function fetchCrossrefJournal(
  deps: DoiDeps,
  doi: string,
): Promise<CrossrefWork | null | DoiFailure> {
  let found: CrossrefWork | null;
  try {
    found = await lookupJournal(doi, {
      fetch: deps.fetch,
      contactEmail: deps.creds.depositorEmail,
    });
  } catch (e) {
    if (e instanceof CrossrefError) {
      return { ok: false, status: 502, error: DOI_ERRORS.crossrefUnavailable };
    }
    throw e;
  }
  if (found && found.type !== 'journal') {
    return invalidJournal('doi', journalDoiNotAJournal(found.type));
  }
  return found;
}

/** Reads a journal Crossref already has, so the admin can use its record as it is. */
export async function lookupSiteJournal(
  deps: DoiDeps,
  input: LookupJournalInput,
): Promise<DoiResult> {
  const config = await dbGetDoiConfig(deps.prisma, input.siteId);
  if (!config) {
    return STALE;
  }
  const doi = parseJournalDoi(input.doi, config);
  if (typeof doi !== 'string') {
    return doi;
  }
  if (await dbJournalDoiUsedByOtherSite(deps.prisma, input.siteId, doi)) {
    return invalidJournal('doi', DOI_ERRORS.journalDoiTaken);
  }
  const found = await fetchCrossrefJournal(deps, doi);
  if (found === null) {
    return { ok: true, config: null, found: null };
  }
  if ('ok' in found) {
    return found;
  }
  return {
    ok: true,
    config: null,
    found: {
      title: found.title,
      doi,
      issnElectronic: found.issnElectronic,
      issnPrint: found.issnPrint,
    },
  };
}
