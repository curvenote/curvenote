import type { Author, ExternalWorkDTO } from '@curvenote/common';

/**
 * doi.org's answer to `Accept: application/vnd.citationstyles.csl+json`, as much of it as we read.
 * For a Crossref DOI it is Crossref's record; DataCite DOIs come in the same format.
 * https://github.com/citation-style-language/schema/blob/master/schemas/input/csl-data.json
 */
type CslName = { given?: string; family?: string; literal?: string; name?: string; ORCID?: string };
type CslDate = { 'date-parts'?: (number | string)[][]; raw?: string };
type CslItem = {
  title?: string | string[];
  author?: CslName[];
  issued?: CslDate;
  published?: CslDate;
  'published-online'?: CslDate;
  posted?: CslDate;
  'container-title'?: string | string[];
  institution?: { name?: string }[];
  publisher?: string;
  type?: string;
};

/**
 * Bounds on what is echoed into API DTOs: the record's fields go verbatim into public responses,
 * so a source's oversized or abusive values are cut to lengths a real record never reaches.
 */
const MAX_FIELD_CHARS = 1_024;
const MAX_NAME_CHARS = 256;
const MAX_AUTHORS = 200;

/** Cut at `maxChars` UTF-16 units, never between the two halves of a surrogate pair (an emoji). */
function bounded(value: string, maxChars: number): string {
  return value.length > maxChars ? value.slice(0, maxChars).replace(/[\uD800-\uDBFF]$/, '') : value;
}

/** The field as a string, or undefined when the record carries some other type. */
function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function first(value: unknown): string | undefined {
  const raw = Array.isArray(value) ? value.find(text) : value;
  const collapsed = text(raw)?.replace(/\s+/g, ' ').trim();
  return collapsed || undefined;
}

/** `https://orcid.org/0000-0002-1825-0097` or `http://orcid.org/…` as the bare id. */
function orcid(value: unknown): string | undefined {
  return text(value)
    ?.match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i)?.[0]
    .toUpperCase();
}

function author(name: CslName): Author | null {
  const full =
    text(name.literal)?.trim() ||
    text(name.name)?.trim() ||
    [name.given, name.family]
      .map((part) => text(part)?.trim())
      .filter(Boolean)
      .join(' ');
  if (!full) return null;
  const id = orcid(name.ORCID);
  const displayName = bounded(full, MAX_NAME_CHARS);
  return id ? { name: displayName, orcid: id } : { name: displayName };
}

/**
 * As precise as the registry gives it: `2024`, `2024-01` or `2024-01-15`. A part that can't be
 * real (month 13, February 30) is dropped with what follows it, so the result always parses.
 */
function isoDate(date: CslDate | undefined): string | undefined {
  const dateParts = date && typeof date === 'object' ? date['date-parts'] : undefined;
  const parts = Array.isArray(dateParts) ? dateParts.find(Array.isArray) : undefined;
  const [year, month, day] = (parts ?? []).map((part) => Number(part));
  if (!Number.isInteger(year) || year < 1000 || year > 9999) return undefined;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (!Number.isInteger(month) || month < 1 || month > 12) return String(year);
  // Day 0 of the next month is the last day of this one
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (!Number.isInteger(day) || day < 1 || day > daysInMonth) return `${year}-${pad(month)}`;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/**
 * The work-shaped fields of a doi.org CSL-JSON record. A preprint server is its `institution`
 * (some preprint servers' records have no container title).
 * @returns null when the record has no title, which is no use to show
 */
export function externalWorkFromCsl(data: unknown, doi: string): ExternalWorkDTO | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const item = data as CslItem;
  const title = first(item.title);
  if (!title) return null;
  const authors = (Array.isArray(item.author) ? item.author : [])
    .flatMap((name) => {
      const parsed = name && typeof name === 'object' ? author(name) : null;
      return parsed ? [parsed] : [];
    })
    .slice(0, MAX_AUTHORS);
  const date =
    isoDate(item.issued) ??
    isoDate(item.posted) ??
    isoDate(item['published-online']) ??
    isoDate(item.published);
  const container =
    first(item['container-title']) ??
    first(Array.isArray(item.institution) ? item.institution[0]?.name : undefined);
  const publisher = first(item.publisher);
  const type = first(item.type);
  return {
    title: bounded(title, MAX_FIELD_CHARS),
    authors,
    doi,
    ...(date ? { date_published: date } : {}),
    ...(container ? { container: bounded(container, MAX_FIELD_CHARS) } : {}),
    ...(publisher ? { publisher: bounded(publisher, MAX_FIELD_CHARS) } : {}),
    ...(type ? { type: bounded(type, MAX_FIELD_CHARS) } : {}),
  };
}
