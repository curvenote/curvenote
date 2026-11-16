import type { Element } from 'xast';
import { contributorXml, e } from 'crossref-utils-sdk';
import type { ContributorOptions } from 'crossref-utils-sdk';
import { DOI_AUTHOR_TYPE, extractOrcidId } from '@curvenote/scms-core';
import { resolveAuthorType } from './authorTypes.js';
import type { SavedAuthor } from './authorTypes.js';
import type {
  DepositAffiliation,
  DepositAuthor,
  DepositFrontmatter,
  DepositIssue,
  DepositSummary,
  NameSplit,
} from './types.js';

type ParsedName = { literal: string; given?: string; family: string };

function nameOf(author: DepositAuthor): string {
  const parsed = author.nameParsed;
  if (parsed?.given && parsed?.family) {
    return parsed.literal ?? `${parsed.given} ${parsed.family}`;
  }
  return (author.name ?? parsed?.literal ?? '').trim();
}

type PersonName = { nameParsed: ParsedName; nameSplit?: NameSplit };

function personName(author: DepositAuthor, literal: string): PersonName {
  const parsed = author.nameParsed;
  if (parsed?.given && parsed?.family) {
    return {
      nameParsed: { literal, given: parsed.given, family: parsed.family },
    };
  }
  const cut = literal.lastIndexOf(' ');
  if (cut <= 0) {
    return { nameParsed: { literal, family: literal } };
  }
  const nameSplit = { given: literal.slice(0, cut), family: literal.slice(cut + 1) };
  return { nameParsed: { literal, ...nameSplit }, nameSplit };
}

type PersonOptions = Omit<ContributorOptions, 'nameParsed'> & { nameParsed: ParsedName };

/** Crossref allows a person with only a surname; `contributorXml` always writes `given_name`. */
function personXml({ nameParsed, ...options }: PersonOptions): Element {
  const { given } = nameParsed;
  const element = contributorXml({ ...options, nameParsed: { ...nameParsed, given: given ?? '' } });
  if (given) {
    return element;
  }
  return {
    ...element,
    children: element.children.filter(
      (child) => !(child.type === 'element' && child.name === 'given_name'),
    ),
  };
}

function affiliationsFor(
  author: DepositAuthor,
  records: DepositAffiliation[],
): ContributorOptions['affiliations'] {
  return (author.affiliations ?? []).map((ref) => {
    const record = records.find((r) => r.id === ref);
    const name = record?.name ?? record?.institution ?? ref;
    return {
      id: record?.id ?? ref,
      name,
      ror: record?.ror,
      department: record?.department,
      city: record?.city,
      country: record?.country,
    };
  });
}

function organizationXml(name: string, sequence: 'first' | 'additional'): Element {
  return e('organization', { sequence, contributor_role: 'author' }, name);
}

/**
 * Crossref `<contributors>` from merged frontmatter, each author as the type `resolveAuthorType`
 * gives it; one still waiting for an answer is built as its suggestion, or a person. An author
 * with no name blocks; other gaps are warnings. Never throws.
 */
export function contributorsFromFrontmatter(
  fm: DepositFrontmatter,
  saved: SavedAuthor[],
): {
  element?: Element;
  /** The authors that made it into `element`, for the summary. */
  authors: DepositSummary['authors'];
  issues: DepositIssue[];
} {
  const issues: DepositIssue[] = [];
  const records = fm.affiliations ?? [];
  const elements: Element[] = [];
  const authors: DepositSummary['authors'] = [];
  (fm.authors ?? []).forEach((author, index) => {
    const sequence = elements.length === 0 ? 'first' : 'additional';
    const name = nameOf(author);
    if (!name) {
      issues.push({
        severity: 'blocking',
        code: 'author_missing_name',
        message: 'An author has no name. Add it before registering the DOI.',
        path: `authors[${index}]`,
      });
      return;
    }
    // extractOrcidId can return a lowercase check digit (e.g. '...000x'); Crossref's orcid_t
    // pattern only accepts uppercase 'X'.
    const orcid = author.orcid
      ? (extractOrcidId(author.orcid)?.toUpperCase() ?? undefined)
      : undefined;
    const resolution = resolveAuthorType(
      { name, collaboration: author.collaboration, orcid },
      saved,
    );
    const { nameParsed, nameSplit } = personName(author, name);
    if (resolution.type === DOI_AUTHOR_TYPE.ORGANIZATION) {
      authors.push({ name, nameSplit, ...resolution });
      elements.push(organizationXml(name, sequence));
      return;
    }
    if (nameSplit) {
      issues.push({
        severity: 'warning',
        code: 'author_name_unparsed',
        message: `Name of "${name}" was split on its last space; check given and family names.`,
        path: `authors[${index}]`,
      });
    }
    authors.push({ name, orcid, nameSplit, ...resolution });
    elements.push(
      personXml({
        nameParsed,
        orcid,
        affiliations: affiliationsFor(author, records),
        sequence,
        contributor_role: 'author',
      }),
    );
  });
  if (elements.length === 0) {
    issues.push({ severity: 'warning', code: 'missing_authors', message: 'No authors found' });
    return { element: undefined, authors, issues };
  }
  return { element: e('contributors', elements), authors, issues };
}
