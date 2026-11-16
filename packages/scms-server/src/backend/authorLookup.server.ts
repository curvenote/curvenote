import { data } from 'react-router';
import { isValidOrcid } from '@curvenote/scms-core/server';
import { fetchOrcidPerson, searchOrcid, searchOrcidById } from './orcidLookup.server.js';
import { searchRor } from './rorLookup.server.js';

const AUTHOR_LOOKUP_INTENTS = [
  'fetch-orcid',
  'search-orcid',
  'search-orcid-by-id',
  'search-ror',
] as const;

export type AuthorLookupIntent = (typeof AUTHOR_LOOKUP_INTENTS)[number];

export function isAuthorLookupIntent(intent: unknown): intent is AuthorLookupIntent {
  return AUTHOR_LOOKUP_INTENTS.some((known) => known === intent);
}

function postedText(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function lookupError(message: string, status: number) {
  return data({ error: { type: 'general', message } }, { status });
}

async function answerOrcidRecord(orcid: string) {
  const person = await fetchOrcidPerson(orcid);
  if (!person) {
    return lookupError('Could not find this ORCID or fetch public record.', 404);
  }
  return data({
    name: person.name,
    orcid: person.orcid,
    ...(person.email && { email: person.email }),
    affiliations: person.affiliations ?? [],
  });
}

export async function answerAuthorLookup(intent: AuthorLookupIntent, form: FormData) {
  if (intent === 'search-orcid') {
    return data({ results: await searchOrcid(postedText(form, 'q')) });
  }
  if (intent === 'search-ror') {
    return data({ results: await searchRor(postedText(form, 'q')) });
  }
  const orcid = postedText(form, 'orcid');
  if (!isValidOrcid(orcid)) {
    return lookupError('Invalid ORCID format.', 400);
  }
  if (intent === 'search-orcid-by-id') {
    return data({ results: await searchOrcidById(orcid) });
  }
  return answerOrcidRecord(orcid);
}
