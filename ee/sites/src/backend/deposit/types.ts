import type { GenericParent } from 'myst-common';
import type { DoiBatchOptions, JournalArticle, Preprint } from 'crossref-utils-sdk';
import type { DoiContentType } from '@curvenote/scms-core';
import type { DoiConfigSnapshot } from '../doi/types.js';
import type { AuthorTypeResolution, SavedAuthor } from './authorTypes.js';

export type DepositIssue = {
  severity: 'blocking' | 'warning';
  code: string;
  message: string;
  path?: string;
};

/** How a person's name reaches Crossref when the source only gave it whole. */
export type NameSplit = { given: string; family: string };

export type DepositAuthor = {
  id?: string;
  name?: string;
  nameParsed?: { literal?: string; given?: string; family?: string };
  collaboration?: boolean;
  orcid?: string;
  /** Affiliation ids, or bare names on older builds. */
  affiliations?: string[];
};

export type DepositAffiliation = {
  id?: string;
  name?: string;
  institution?: string;
  ror?: string;
  department?: string;
  city?: string;
  country?: string;
};

export type DepositLicense = { id?: string; url?: string; CC?: boolean };

/** The frontmatter fields a posted_content deposit reads, after the overlay. */
export type DepositFrontmatter = {
  title?: string;
  subtitle?: string;
  date?: string;
  license?: { content?: DepositLicense } | string;
  authors?: DepositAuthor[];
  affiliations?: DepositAffiliation[];
};

/** The Site's journal as the deposit writes it. */
export type DepositJournal = {
  title: string;
  abbrevTitle?: string;
  /** Missing for a journal identified by its ISSN alone. */
  doi?: string;
  issnElectronic?: string;
  issnPrint?: string;
};

export type DepositSource = {
  submissionVersionId: string;
  siteId: string;
  /** The submission's kind: its title for messages, and what its DOIs register as (null: none). */
  kind: { title: string; doiContentType: DoiContentType | null };
  /** The Site's title. */
  siteTitle: string;
  doiConfig: DoiConfigSnapshot | null;
  journal: DepositJournal | null;
  /** The Site's home page; the journal DOI resolves there. */
  siteUrl?: string;
  dates: {
    /** `Submission.date_published`. */
    submissionPublished?: string;
    /** `SubmissionVersion.date_published`. Not read by the mapper. */
    versionPublished?: string;
    /** `WorkVersion.date`. */
    workVersion?: string;
  };
  frontmatter: DepositFrontmatter;
  /** How the site registers each author without an ORCID, by name. */
  savedAuthors: SavedAuthor[];
  abstractMdast?: GenericParent;
  /** citation key -> DOI, from the index page's references. */
  citations: Record<string, string>;
};

export type DepositOptions = {
  doi: string;
  batchId: string;
  timestamp: number;
  resourceUrl: string;
  depositor: { name: string; email: string };
};

/** What the Register DOI dialog shows: the same values the deposit is built from, readable. */
export type DepositSummary = {
  contentType: DoiContentType;
  title: string;
  subtitle?: string;
  /** Publication date as deposited: the UTC calendar day, `YYYY-MM-DD`. */
  date: string;
  /** `nameSplit` only when the name was split on its last space, for whichever type it ends up as. */
  authors: ({ name: string; orcid?: string; nameSplit?: NameSplit } & AuthorTypeResolution)[];
  license?: string;
  hasAbstract: boolean;
  citationCount: number;
  journal?: { title: string; doi?: string };
  /** The posting server a preprint names (the Site's title). */
  postingServer?: string;
};

/** The SDK input the XML is built from, by content type. */
export type DepositBody =
  | { contentType: 'PREPRINT'; preprint: Preprint }
  | {
      contentType: 'JOURNAL_ARTICLE';
      article: JournalArticle;
      journal: DepositJournal;
      journalUrl: string;
    };

/** What the XML registers the DOI as, and for a Journal Article the journal it was built from. */
export type DepositTarget =
  { contentType: 'PREPRINT' } | { contentType: 'JOURNAL_ARTICLE'; journal: DepositJournal };

export type MappedDeposit = { batch: DoiBatchOptions; issues: DepositIssue[] } & (
  { ready: false } | { ready: true; body: DepositBody; summary: DepositSummary }
);

export type AssembledDeposit = { issues: DepositIssue[]; doi: string } & (
  { ready: false } | { ready: true; xml: string; target: DepositTarget; summary: DepositSummary }
);

export const DEPOSITOR_NAME = 'Curvenote';

export const NO_WEB_VERSION =
  "This work has no web version, so it can't get a DOI until one is built.";
