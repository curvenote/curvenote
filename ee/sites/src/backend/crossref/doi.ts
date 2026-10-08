const LEADING = /^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/|doi\.org\/)/i;
const DOI_RE = /^10\.\d{4,9}\/\S+$/;

/** What a person pastes ("doi:…", "https://doi.org/…") to the bare DOI, or null. */
export function normalizeDoi(raw: string): string | null {
  const doi = raw.trim().replace(LEADING, '').trim().replace(/\/+$/, '');
  return DOI_RE.test(doi) ? doi : null;
}

export function doiPrefix(doi: string): string {
  return doi.slice(0, doi.indexOf('/'));
}

/** DOIs are case-insensitive; Crossref returns them lowercased. */
export function sameDoi(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}
