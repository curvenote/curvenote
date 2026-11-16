import { correspondingAuthor } from './correspondingAuthor.js';
import { error, fail, pass } from './results.js';
import type { CheckResult } from './types.js';
import { isBlank } from './utils.js';

export type AuthorFields = {
  name?: string;
  email?: string;
  phone?: string;
  corresponding?: boolean;
  affiliations?: unknown[];
};

const AUTHORS_EXIST = 'authors-exist';

export function validateAuthorsExist(authors: AuthorFields[]): CheckResult {
  if (authors.length === 0) {
    return fail('No authors found', { help: 'Add authors to your project' });
  }
  return pass(`Found ${authors.length} authors`, { nice: 'Authors found 👋' });
}

export function validateCorrespondingAuthor(authors: AuthorFields[]): CheckResult | CheckResult[] {
  const help = 'Add an email to one of the authors';
  if (authors.length === 0) {
    return error('No authors found', { cause: AUTHORS_EXIST, help });
  }
  const corresponding = correspondingAuthor(authors);
  if (corresponding?.corresponding && isBlank(corresponding.email)) {
    return fail(`${corresponding.name} is the corresponding author but has no email`, {
      help: 'Add an email for the corresponding author',
    });
  }
  const authorsWithEmails = authors.filter((a) => !!a.email);
  if (authorsWithEmails.length === 0) {
    return fail('No authors provided an email', {
      help,
      note: `There were ${authors.length} authors found, none of them had emails`,
    });
  }
  return authorsWithEmails.map(({ name, email }) =>
    pass(`${name} provided an email: <${email}>`, { nice: 'Corresponding author is set 📧' }),
  );
}

export function validateAuthorsHaveAffiliations(
  authors: AuthorFields[],
): CheckResult | CheckResult[] {
  const help = 'Add an affiliation to each author';
  if (authors.length === 0) {
    return error('No authors found', { cause: AUTHORS_EXIST, help });
  }
  return authors.map(({ name, affiliations }) =>
    affiliations && affiliations.length > 0
      ? pass(`${name} has an affiliation`, { nice: 'All authors have affiliations 🏫' })
      : fail(`${name} does not have an affiliation`, { help }),
  );
}
