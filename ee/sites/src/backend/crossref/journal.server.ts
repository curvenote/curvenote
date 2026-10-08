import { z } from 'zod';
import { CrossrefError, crossrefFetch } from './client.server.js';
import type { FetchOpts } from './client.server.js';

const WORKS_API = 'https://api.crossref.org/works';
const TIMEOUT_MS = 10_000;

const IssnTypeSchema = z.object({ type: z.string(), value: z.string() });

const WorkResponseSchema = z.object({
  message: z.object({
    type: z.string().min(1),
    title: z.array(z.string()).default([]),
    ISSN: z.array(z.string()).default([]),
    'issn-type': z.array(IssnTypeSchema).default([]),
  }),
});

export type CrossrefWork = {
  type: string;
  title: string;
  issns: string[];
  issnElectronic: string | null;
  issnPrint: string | null;
};

/** The public record of a DOI, or null when Crossref does not know it. */
export async function lookupJournal(
  doi: string,
  opts?: FetchOpts & { contactEmail?: string },
): Promise<CrossrefWork | null> {
  const resp = await crossrefFetch(
    {
      label: 'Crossref works lookup',
      url: `${WORKS_API}/${encodeURIComponent(doi)}`,
      init: opts?.contactEmail
        ? { headers: { 'User-Agent': `Curvenote-SCMS (mailto:${opts.contactEmail})` } }
        : undefined,
      timeoutMs: TIMEOUT_MS,
      expect: [404],
    },
    opts,
  );
  if (resp.status === 404) {
    return null;
  }
  let json: unknown;
  try {
    json = await resp.json();
  } catch {
    throw new CrossrefError('Crossref works lookup returned an unexpected body', resp.status);
  }
  const parsed = WorkResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw new CrossrefError('Crossref works lookup returned an unexpected body', resp.status);
  }
  const { type, title, ISSN, 'issn-type': issnTypes } = parsed.data.message;
  const issnOf = (kind: string) => issnTypes.find((issn) => issn.type === kind)?.value ?? null;
  return {
    type,
    title: title[0] ?? '',
    issns: ISSN,
    issnElectronic: issnOf('electronic'),
    issnPrint: issnOf('print'),
  };
}
