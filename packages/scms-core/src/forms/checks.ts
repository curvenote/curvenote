import {
  CheckStatus,
  correspondingAuthor,
  validateAbstractExists,
  validateAuthorsExist,
  validateAuthorsHaveAffiliations,
  validateAuthorsHaveOrcid,
  validateCompetingInterestsExist,
  validateCorrespondingAuthor,
  validateCorrespondingAuthorPhone,
  validateFundingExists,
  validateLicenseExists,
  validateTitleExists,
  type Check,
  type CheckResult,
} from '@curvenote/check-definitions';
import { summarizeAuthors } from '../utils/authors.js';
import { plural } from '../utils/plural.js';
import { truncate } from '../utils/truncate.js';
import type { WorkFields } from './workFields.js';

type ChecksIssue = { message: string; help?: string };

export type ChecksRow = {
  id: string;
  label: string;
  value: string;
  issues: ChecksIssue[];
  optional?: boolean;
};

type RowCheck = {
  label: string;
  value: (work: WorkFields) => string;
  validate: (work: WorkFields) => CheckResult | CheckResult[];
};

const LINE_LENGTH = 120;

function contactValue({ authors }: WorkFields): string {
  const author = correspondingAuthor(authors);
  if (!author) {
    return '';
  }
  if (!author.email) {
    return author.name ?? '';
  }
  return `${author.name} <${author.email}>`;
}

function orcidValue({ authors }: WorkFields): string {
  const withOrcid = [validateAuthorsHaveOrcid(authors)]
    .flat()
    .filter(({ status }) => status === CheckStatus.pass).length;
  if (withOrcid === 0) {
    return '';
  }
  return plural('%s author(s) with an ORCID', withOrcid);
}

function fundingValue({ funding }: WorkFields): string {
  const statements = funding.flatMap(({ statement }) => (statement ? [statement] : []));
  if (statements.length > 0) {
    return truncate(statements.join('; '), LINE_LENGTH);
  }
  const awardCount = funding.flatMap(({ awards }) => awards ?? []).length;
  if (awardCount === 0) {
    return '';
  }
  return plural('%s award(s)', awardCount);
}

const ROW_CHECKS: Record<string, RowCheck> = {
  'title-exists': {
    label: 'Title',
    value: ({ title }) => title,
    validate: ({ title }) => validateTitleExists(title),
  },
  'abstract-exists': {
    label: 'Abstract',
    value: ({ abstract }) => truncate(abstract ?? '', LINE_LENGTH),
    validate: ({ abstract }) => validateAbstractExists(abstract),
  },
  'authors-exist': {
    label: 'Authors',
    value: ({ authors }) => summarizeAuthors(authors),
    validate: ({ authors }) => validateAuthorsExist(authors),
  },
  'authors-have-affiliations': {
    label: 'Affiliations',
    value: ({ affiliations }) =>
      truncate(affiliations.flatMap(({ name }) => (name ? [name] : [])).join(', '), LINE_LENGTH),
    validate: ({ authors }) => validateAuthorsHaveAffiliations(authors),
  },
  'authors-corresponding': {
    label: 'Corresponding author',
    value: contactValue,
    validate: ({ authors }) => validateCorrespondingAuthor(authors),
  },
  'authors-corresponding-phone': {
    label: 'Phone',
    value: ({ authors }) => correspondingAuthor(authors)?.phone ?? '',
    validate: ({ authors }) => validateCorrespondingAuthorPhone(authors),
  },
  'authors-have-orcid': {
    label: 'ORCID',
    value: orcidValue,
    validate: ({ authors }) => validateAuthorsHaveOrcid(authors),
  },

  'funding-exists': {
    label: 'Funding',
    value: fundingValue,
    validate: ({ funding }) => validateFundingExists(funding),
  },
  'license-exists': {
    label: 'License',
    value: ({ license }) => license ?? '',
    validate: ({ license }) => validateLicenseExists(license),
  },
  'competing-interests-exist': {
    label: 'Competing interests',
    value: ({ competingInterests }) => truncate(competingInterests ?? '', LINE_LENGTH),
    validate: ({ competingInterests }) => validateCompetingInterestsExist(competingInterests),
  },
};

function issuesOf(results: CheckResult[], label: string): ChecksIssue[] {
  return results
    .filter(({ status }) => status !== CheckStatus.pass)
    .map(({ message, help }) => ({ message: message ?? label, help }));
}

export function checksRows(work: WorkFields, checks: Check[]): ChecksRow[] {
  return checks.flatMap(({ id, optional }) => {
    const rowCheck = ROW_CHECKS[id];
    if (!rowCheck) {
      return [];
    }
    const { label, value, validate } = rowCheck;
    const issues = issuesOf([validate(work)].flat(), label);
    return [{ id, label, value: value(work), issues, optional }];
  });
}

export function missingChecks(rows: ChecksRow[]): ChecksRow[] {
  return rows.filter(({ issues, optional }) => issues.length > 0 && !optional);
}
