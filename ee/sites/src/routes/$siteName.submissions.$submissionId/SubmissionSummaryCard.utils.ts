import { buildUrl } from 'doi-utils';

export function getNamedAuthors(authors: { name: string }[] | undefined): { name: string }[] {
  return authors?.filter((author) => author.name.trim().length > 0) ?? [];
}

export function getDoiHref(doi: string | undefined): string | undefined {
  return doi ? buildUrl(doi) : undefined;
}
