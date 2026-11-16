import { crossrefFetch } from '../crossref/client.server.js';
import type { FetchOpts } from '../crossref/client.server.js';

const HANDLES_API = 'https://doi.org/api/handles';
const TIMEOUT_MS = 3_000;

/** Whether doi.org resolves the DOI yet. A failed or slow lookup counts as not yet. */
export async function doiOrgHasDoi(doi: string, opts?: FetchOpts): Promise<boolean> {
  try {
    const resp = await crossrefFetch(
      {
        label: 'doi.org handle lookup',
        url: `${HANDLES_API}/${encodeURIComponent(doi)}`,
        timeoutMs: TIMEOUT_MS,
        expect: [404],
      },
      opts,
    );
    return resp.ok;
  } catch (error) {
    console.warn('[doi] doi.org lookup failed', doi, (error as Error).message);
    return false;
  }
}
