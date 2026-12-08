import { doiPrefix } from '../crossref/doi.js';
import type { DoiConfigRow } from './db.server.js';
import { dbJournalTakenByOtherSite } from './journal.db.server.js';
import { issnSet } from './journal.lookup.server.js';
import type { CrossrefJournalDTO, DoiDeps, JournalMatchDTO } from './types.js';

type MatchConfig = Pick<DoiConfigRow, 'site_id' | 'prefix'>;

async function toMatch(
  deps: DoiDeps,
  config: MatchConfig,
  journal: CrossrefJournalDTO,
): Promise<JournalMatchDTO> {
  const { title, doi, issnElectronic, issnPrint } = journal;
  const taken = await dbJournalTakenByOtherSite(deps.prisma, config.site_id, {
    doi,
    issns: issnSet(journal),
  });
  const match = { title, doi, issnElectronic, issnPrint, takenByOtherSite: taken !== null };
  if (doi && doiPrefix(doi) !== config.prefix) {
    return { ...match, outsidePrefix: true };
  }
  return match;
}

/** Crossref's journals as the dialog offers them to this Site. */
export async function journalMatches(
  deps: DoiDeps,
  config: MatchConfig,
  journals: CrossrefJournalDTO[],
): Promise<JournalMatchDTO[]> {
  return Promise.all(journals.map((journal) => toMatch(deps, config, journal)));
}
