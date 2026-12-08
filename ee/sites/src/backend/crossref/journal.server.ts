import { z } from 'zod';
import { CrossrefError, crossrefFetch } from './client.server.js';
import type { FetchOpts } from './client.server.js';
import { normalizeIssn } from './issn.js';

const WORKS_API = 'https://api.crossref.org/works';
const JOURNALS_API = 'https://api.crossref.org/journals';
const TIMEOUT_MS = 10_000;

const IssnTypeSchema = z.object({ type: z.string(), value: z.string() });

const WorkSchema = z.object({
  type: z.string().min(1),
  title: z.array(z.string()).default([]),
  ISSN: z.array(z.string()).default([]),
  'issn-type': z.array(IssnTypeSchema).default([]),
});

const WorkResponseSchema = z.object({ message: WorkSchema });

const JournalResponseSchema = z.object({
  message: z.object({
    title: z.string().default(''),
    ISSN: z.array(z.string()).default([]),
    'issn-type': z.array(IssnTypeSchema).default([]),
  }),
});

const TitleDoisResponseSchema = z.object({
  message: z.object({ items: z.array(z.object({ DOI: z.string().min(1) })) }),
});

const SearchResponseSchema = z.object({
  message: z.object({ items: z.array(WorkSchema.extend({ DOI: z.string().min(1) })) }),
});

export type CrossrefWork = {
  type: string;
  title: string;
  issnElectronic: string | null;
  issnPrint: string | null;
};

/** A journal as Crossref knows it by ISSN, with its title-level DOIs (none, one or several). */
export type CrossrefIssnJournal = {
  title: string;
  issnElectronic: string | null;
  issnPrint: string | null;
  dois: string[];
};

export type CrossrefJournalMatch = Omit<CrossrefWork, 'type'> & { doi: string };

type ContactOpts = FetchOpts & { contactEmail?: string };

function contactInit(opts?: ContactOpts): RequestInit | undefined {
  return opts?.contactEmail
    ? { headers: { 'User-Agent': `Curvenote-SCMS (mailto:${opts.contactEmail})` } }
    : undefined;
}

type IssnType = z.output<typeof IssnTypeSchema>;

/** Crossref's deposit schema reads an ISSN without media_type as print; we take the next as electronic. */
function typedIssns(issns: string[], issnTypes: IssnType[]): IssnType[] {
  if (issnTypes.length > 0) {
    return issnTypes;
  }
  return issns.map((value, i) => ({ type: i === 0 ? 'print' : 'electronic', value }));
}

type IssnPair = Pick<CrossrefWork, 'issnElectronic' | 'issnPrint'>;

/**
 * Normalized ISSNs, leaving out one whose check digit is wrong; one listed as both electronic and
 * print is offered once, as electronic.
 */
function issnPair(issns: string[], issnTypes: IssnType[]): IssnPair {
  const typed = typedIssns(issns, issnTypes);
  const issnOf = (kind: string) => {
    const value = typed.find((issn) => issn.type === kind)?.value;
    if (!value) {
      return null;
    }
    return normalizeIssn(value);
  };
  const issnElectronic = issnOf('electronic');
  const issnPrint = issnOf('print');
  if (issnPrint === issnElectronic) {
    return { issnElectronic, issnPrint: null };
  }
  return { issnElectronic, issnPrint };
}

function toCrossrefWork(work: z.output<typeof WorkSchema>): CrossrefWork {
  const { type, title, ISSN, 'issn-type': issnTypes } = work;
  return { type, title: title[0] ?? '', ...issnPair(ISSN, issnTypes) };
}

async function parsedBody<T extends z.ZodTypeAny>(
  resp: Response,
  schema: T,
  label: string,
): Promise<z.output<T>> {
  let json: unknown;
  try {
    json = await resp.json();
  } catch {
    throw new CrossrefError(`${label} returned an unexpected body`, resp.status);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new CrossrefError(`${label} returned an unexpected body`, resp.status);
  }
  return parsed.data;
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
  const parsed = await parsedBody(resp, WorkResponseSchema, 'Crossref works lookup');
  return toCrossrefWork(parsed.message);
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
  const parsed = await parsedBody(resp, SearchResponseSchema, 'Crossref journal search');
  return parsed.message.items.map((item) => {
    const { title, issnElectronic, issnPrint } = toCrossrefWork(item);
    return { doi: item.DOI, title, issnElectronic, issnPrint };
  });
}

function titleDoisUrl(issn: string): string {
  const params: [string, string][] = [
    ['filter', `issn:${issn},type:journal`],
    ['rows', '10'],
    ['select', 'DOI'],
  ];
  const search = params.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
  return `${WORKS_API}?${search}`;
}

/** The journal Crossref has under an ISSN, or null when Crossref does not know the ISSN. */
export async function lookupJournalByIssn(
  issn: string,
  opts?: ContactOpts,
): Promise<CrossrefIssnJournal | null> {
  const journalResp = await crossrefFetch(
    {
      label: 'Crossref journal lookup',
      url: `${JOURNALS_API}/${encodeURIComponent(issn)}`,
      init: contactInit(opts),
      timeoutMs: TIMEOUT_MS,
      expect: [404],
    },
    opts,
  );
  if (journalResp.status === 404) {
    return null;
  }
  const journal = await parsedBody(journalResp, JournalResponseSchema, 'Crossref journal lookup');
  const doisResp = await crossrefFetch(
    {
      label: 'Crossref journal DOIs lookup',
      url: titleDoisUrl(issn),
      init: contactInit(opts),
      timeoutMs: TIMEOUT_MS,
    },
    opts,
  );
  const titleDois = await parsedBody(
    doisResp,
    TitleDoisResponseSchema,
    'Crossref journal DOIs lookup',
  );
  const { title, ISSN, 'issn-type': issnTypes } = journal.message;
  return {
    title,
    ...issnPair(ISSN, issnTypes),
    dois: titleDois.message.items.map((item) => item.DOI),
  };
}
