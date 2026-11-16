import { normalizeDoi } from '../crossref/doi.js';
import { CrossrefError } from '../crossref/client.server.js';
import { searchJournals } from '../crossref/journal.server.js';
import type { CrossrefJournalMatch } from '../crossref/journal.server.js';
import { dbGetDoiConfig } from './db.server.js';
import type { DoiConfigRow } from './db.server.js';
import { DOI_ERRORS, STALE } from './errors.js';
import { dbJournalDoiUsedByOtherSite } from './journal.db.server.js';
import { fetchCrossrefJournal, parseJournalDoi } from './journal.lookup.server.js';
import type { DoiDeps, DoiFailure, DoiResult, JournalMatchDTO } from './types.js';

type SearchJournalsInput = { siteId: string; query: string };

async function journalAtDoi(
  deps: DoiDeps,
  query: string,
  config: DoiConfigRow,
): Promise<CrossrefJournalMatch[] | DoiFailure> {
  const doi = parseJournalDoi(query, config);
  if (typeof doi !== 'string') {
    return doi;
  }
  const found = await fetchCrossrefJournal(deps, doi);
  if (found === null) {
    return [];
  }
  if ('ok' in found) {
    return found;
  }
  const { title, issnElectronic, issnPrint } = found;
  return [{ title, doi, issnElectronic, issnPrint }];
}

async function crossrefMatches(
  deps: DoiDeps,
  query: string,
  prefix: string,
): Promise<CrossrefJournalMatch[] | DoiFailure> {
  try {
    return await searchJournals(query, prefix, {
      fetch: deps.fetch,
      contactEmail: deps.creds.depositorEmail,
    });
  } catch (e) {
    if (e instanceof CrossrefError) {
      return { ok: false, status: 502, error: DOI_ERRORS.crossrefUnavailable };
    }
    throw e;
  }
}

async function toMatch(
  deps: DoiDeps,
  siteId: string,
  journal: CrossrefJournalMatch,
): Promise<JournalMatchDTO> {
  const { title, doi, issnElectronic, issnPrint } = journal;
  const takenByOtherSite = await dbJournalDoiUsedByOtherSite(deps.prisma, siteId, doi);
  return { title, doi, issnElectronic, issnPrint, takenByOtherSite };
}

export async function searchSiteJournals(
  deps: DoiDeps,
  input: SearchJournalsInput,
): Promise<DoiResult> {
  const query = input.query.trim();
  if (!query) {
    return { ok: true, config: null, matches: [] };
  }
  const config = await dbGetDoiConfig(deps.prisma, input.siteId);
  if (!config) {
    return STALE;
  }
  let found: CrossrefJournalMatch[] | DoiFailure;
  if (normalizeDoi(query)) {
    found = await journalAtDoi(deps, query, config);
  } else {
    found = await crossrefMatches(deps, query, config.prefix);
  }
  if (!Array.isArray(found)) {
    return found;
  }
  const matches = await Promise.all(found.map((journal) => toMatch(deps, input.siteId, journal)));
  return { ok: true, config: null, matches };
}
