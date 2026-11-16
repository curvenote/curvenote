import { z } from 'zod';
import { CrossrefError, crossrefFetch } from './client.server.js';
import type { FetchOpts } from './client.server.js';

const WORKS_API = 'https://api.crossref.org/works';
const TIMEOUT_MS = 10_000;

const IssnTypeSchema = z.object({ type: z.string(), value: z.string() });

const WorkSchema = z.object({
  type: z.string().min(1),
  title: z.array(z.string()).default([]),
  ISSN: z.array(z.string()).default([]),
  'issn-type': z.array(IssnTypeSchema).default([]),
});

const WorkResponseSchema = z.object({ message: WorkSchema });

const SearchResponseSchema = z.object({
  message: z.object({ items: z.array(WorkSchema.extend({ DOI: z.string().min(1) })) }),
});

export type CrossrefWork = {
  type: string;
  title: string;
  issns: string[];
  issnElectronic: string | null;
  issnPrint: string | null;
};

export type CrossrefJournalMatch = Omit<CrossrefWork, 'type' | 'issns'> & { doi: string };

type ContactOpts = FetchOpts & { contactEmail?: string };

function contactInit(opts?: ContactOpts): RequestInit | undefined {
  return opts?.contactEmail
    ? { headers: { 'User-Agent': `Curvenote-SCMS (mailto:${opts.contactEmail})` } }
    : undefined;
}

function toCrossrefWork(work: z.output<typeof WorkSchema>): CrossrefWork {
  const { type, title, ISSN, 'issn-type': issnTypes } = work;
  const issnOf = (kind: string) => issnTypes.find((issn) => issn.type === kind)?.value ?? null;
  return {
    type,
    title: title[0] ?? '',
    issns: ISSN,
    issnElectronic: issnOf('electronic'),
    issnPrint: issnOf('print'),
  };
}

/** The public record of a DOI, or null when Crossref does not know it. */
export async function lookupJournal(
  doi: string,
  opts?: FetchOpts & { contactEmail?: string },
): Promise<CrossrefWork | null> {
  const resp = await crossrefFetch(
    {
      label: 'Crossref works lookup',
      url: `${WORKS_API}/${encodeURIComponent(doi)}`,
      init: contactInit(opts),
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
  return toCrossrefWork(parsed.data.message);
}

function searchUrl(query: string, prefix: string): string {
  const params: [string, string][] = [
    ['query.bibliographic', query],
    ['filter', `type:journal,prefix:${prefix}`],
    ['rows', '10'],
    ['select', 'DOI,title,ISSN,issn-type,type'],
  ];
  const search = params.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
  return `${WORKS_API}?${search}`;
}

export async function searchJournals(
  query: string,
  prefix: string,
  opts?: ContactOpts,
): Promise<CrossrefJournalMatch[]> {
  const resp = await crossrefFetch(
    {
      label: 'Crossref journal search',
      url: searchUrl(query, prefix),
      init: contactInit(opts),
      timeoutMs: TIMEOUT_MS,
    },
    opts,
  );
  let json: unknown;
  try {
    json = await resp.json();
  } catch {
    throw new CrossrefError('Crossref journal search returned an unexpected body', resp.status);
  }
  const parsed = SearchResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw new CrossrefError('Crossref journal search returned an unexpected body', resp.status);
  }
  return parsed.data.message.items.map((item) => {
    const { title, issnElectronic, issnPrint } = toCrossrefWork(item);
    return { doi: item.DOI, title, issnElectronic, issnPrint };
  });
}
