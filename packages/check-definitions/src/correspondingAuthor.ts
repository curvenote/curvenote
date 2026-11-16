import type { AuthorFields } from './authors.js';
import { error, fail, pass } from './results.js';
import type { CheckResult } from './types.js';
import { isBlank } from './utils.js';

export type AffiliationFields = {
  id?: string;
  name?: string;
};

const AUTHORS_CORRESPONDING = 'authors-corresponding';

export function correspondingAuthor(authors: AuthorFields[]): AuthorFields | undefined {
  const marked = authors.find(({ corresponding }) => corresponding);
  return marked ?? authors.find(({ email }) => !isBlank(email));
}

function noCorrespondingAuthor(help: string): CheckResult {
  return error('No corresponding author found', { cause: AUTHORS_CORRESPONDING, help });
}

export function validateCorrespondingAuthorPhone(authors: AuthorFields[]): CheckResult {
  const help = 'Add a phone number for the corresponding author';
  const author = correspondingAuthor(authors);
  if (!author) {
    return noCorrespondingAuthor(help);
  }
  if (isBlank(author.phone)) {
    return fail(`${author.name} does not have a phone number`, { help });
  }
  return pass(`${author.name} has a phone number`, { nice: 'Corresponding author has a phone ☎️' });
}
