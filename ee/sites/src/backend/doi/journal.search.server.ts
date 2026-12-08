import { normalizeDoi } from '../crossref/doi.js';
import { normalizeIssn } from '../crossref/issn.js';
import { searchJournals } from '../crossref/journal.server.js';
import type { CrossrefJournalMatch } from '../crossref/journal.server.js';
import { dbGetDoiConfig } from './db.server.js';
import type { DoiConfigRow } from './db.server.js';
import { STALE } from './errors.js';
import {
  fetchCrossrefJournal,
  fetchCrossrefJournalsByIssn,
  parseJournalDoi,
  withCrossref,
} from './journal.lookup.server.js';
import { journalMatches } from './journal.match.server.js';
import type { CrossrefJournalDTO, DoiDeps, DoiFailure, DoiResult } from './types.js';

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
  return withCrossref(deps, (opts) => searchJournals(query, prefix, opts));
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
  const issn = normalizeIssn(query);
  let found: CrossrefJournalDTO[] | DoiFailure;
  if (normalizeDoi(query)) {
    found = await journalAtDoi(deps, query, config);
  } else if (issn) {
    found = await fetchCrossrefJournalsByIssn(deps, issn);
  } else {
    found = await crossrefMatches(deps, query, config.prefix);
  }
  if (!Array.isArray(found)) {
    return found;
  }
  const matches = await journalMatches(deps, config, found);
  return { ok: true, config: null, matches };
}
