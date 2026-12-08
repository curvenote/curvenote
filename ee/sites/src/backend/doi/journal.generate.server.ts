import { SITE_DOI_CONFIG_MODE } from '@curvenote/scms-core';
import { generateFreeDoi } from '../registration/doi.server.js';
import { dbGetDoiConfig } from './db.server.js';
import { DOI_ERRORS, STALE } from './errors.js';
import type { DoiDeps, DoiResult } from './types.js';

type GenerateJournalDoiInput = { siteId: string };

/** A journal DOI nothing uses yet, for a Site on Curvenote's prefix. Writes nothing. */
export async function generateJournalDoi(
  deps: DoiDeps,
  input: GenerateJournalDoiInput,
): Promise<DoiResult> {
  const config = await dbGetDoiConfig(deps.prisma, input.siteId);
  if (!config) {
    return STALE;
  }
  if (config.mode !== SITE_DOI_CONFIG_MODE.CURVENOTE_PREFIX) {
    return { ok: false, status: 403, error: DOI_ERRORS.journalDoiGenerateCurvenoteOnly };
  }
  let doi: string;
  try {
    doi = await generateFreeDoi(deps.prisma, config.prefix);
  } catch (error: any) {
    console.error('[doi]', error?.message);
    return { ok: false, status: 409, error: DOI_ERRORS.journalDoiGenerateFailed };
  }
  return { ok: true, config: null, doi };
}
