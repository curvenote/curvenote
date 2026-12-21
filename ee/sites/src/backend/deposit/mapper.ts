import { abstractFromMdast } from 'crossref-utils-sdk';
import type { DoiBatchOptions } from 'crossref-utils-sdk';
import { DOI_CONTENT_TYPE, SITE_DOI_CONFIG_STATUS, utcDayFromDate } from '@curvenote/scms-core';
import { doiPrefix } from '../crossref/doi.js';
import { prefixOwner } from '../doi/owner.js';
import { contributorsFromFrontmatter } from './authors.js';
import type {
  DepositBody,
  DepositIssue,
  DepositJournal,
  DepositOptions,
  DepositSource,
  DepositSummary,
  MappedDeposit,
} from './types.js';

export function kindNotEligibleMessage(kindTitle: string): string {
  return `Submissions of kind "${kindTitle}" can't receive DOIs. A site admin can enable it in DOI Registration.`;
}

function blocking(code: string, message: string): DepositIssue {
  return { severity: 'blocking', code, message };
}

function warning(code: string, message: string): DepositIssue {
  return { severity: 'warning', code, message };
}

/** First publication of the submission, else WorkVersion.date. */
function publicationDate(source: DepositSource): Date | undefined {
  const raw = source.dates.submissionPublished ?? source.dates.workVersion;
  if (!raw) {
    return undefined;
  }
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** The Site's journal and the URL its DOI resolves to; undefined only after a blocking issue. */
function journalContainer(
  source: DepositSource,
  issues: DepositIssue[],
): { journal: DepositJournal; journalUrl: string } | undefined {
  const { journal, siteUrl, doiConfig } = source;
  if (!journal) {
    issues.push(blocking('journal_not_configured', 'The Site has no journal set up.'));
  } else if (journal.doi && doiConfig && doiPrefix(journal.doi) !== doiConfig.prefix) {
    issues.push(
      blocking(
        'journal_doi_prefix_mismatch',
        `The journal DOI ${journal.doi} does not use the Site's prefix ${doiConfig.prefix}.`,
      ),
    );
  }
  return journal && siteUrl ? { journal, journalUrl: siteUrl } : undefined;
}

function licenseUrl(source: DepositSource, issues: DepositIssue[]): string | undefined {
  const license = source.frontmatter.license;
  const content = typeof license === 'object' ? license?.content : undefined;
  if (content?.url) {
    return content.url;
  }
  const name = typeof license === 'string' ? license : content?.id;
  if (name) {
    issues.push(
      warning(
        'license_without_url',
        `License "${name}" will not be included because it has no URL`,
      ),
    );
  } else {
    issues.push(warning('missing_license', 'No license information found'));
  }
  return undefined;
}

/**
 * Platform data -> SDK DTOs. Pure and deterministic; never throws: everything `preprintXml` or
 * `journalDepositXml` would throw on is reported as a blocking issue and nothing is built.
 */
export function toDeposit(source: DepositSource, opts: DepositOptions): MappedDeposit {
  const issues: DepositIssue[] = [];
  const batch: DoiBatchOptions = {
    id: opts.batchId,
    timestamp: opts.timestamp,
    depositor: opts.depositor,
  };
  const registrant = source.doiConfig ? prefixOwner(source.doiConfig) : null;
  if (registrant) {
    batch.registrant = registrant;
  }
  if (!source.doiConfig || source.doiConfig.status !== SITE_DOI_CONFIG_STATUS.ACTIVE) {
    issues.push(blocking('site_not_active', 'The site is not set up for DOI registration.'));
  }
  if (source.kind.doiContentType === null) {
    issues.push(blocking('kind_not_eligible', kindNotEligibleMessage(source.kind.title)));
  }
  if (!source.siteUrl) {
    issues.push(blocking('site_url_missing', 'The Site has no domain for its articles.'));
  }
  const container =
    source.kind.doiContentType === DOI_CONTENT_TYPE.JOURNAL_ARTICLE
      ? journalContainer(source, issues)
      : undefined;
  const title = source.frontmatter.title?.trim();
  if (!title) {
    issues.push(blocking('missing_title', 'The article has no title.'));
  }
  const date = publicationDate(source);
  if (!date) {
    issues.push(blocking('missing_date', 'No publication date found for the submission.'));
  }
  const contributors = contributorsFromFrontmatter(source.frontmatter, source.savedAuthors);
  issues.push(...contributors.issues);
  // abstractFromMdast mutates the tree it's given (xref/cite/newline transforms); clone so
  // toDeposit stays pure and never touches the caller's source.
  const abstract = source.abstractMdast
    ? abstractFromMdast(structuredClone(source.abstractMdast))
    : undefined;
  if (!abstract) {
    issues.push(warning('missing_abstract', 'No abstract found'));
  }
  const license = licenseUrl(source, issues);
  // `!title || !date` is already a blocking issue; repeated so TypeScript narrows both.
  if (!title || !date || issues.some((issue) => issue.severity === 'blocking')) {
    return { ready: false, batch, issues };
  }
  const paper = {
    title,
    subtitle: source.frontmatter.subtitle || undefined,
    contributors: contributors.element,
    abstract,
    license,
    doi_data: { doi: opts.doi, resource: opts.resourceUrl },
    citations: Object.keys(source.citations).length > 0 ? source.citations : undefined,
  };
  const body: DepositBody = container
    ? {
        contentType: DOI_CONTENT_TYPE.JOURNAL_ARTICLE,
        article: { ...paper, publication_dates: [date] },
        ...container,
      }
    : {
        contentType: DOI_CONTENT_TYPE.PREPRINT,
        preprint: {
          ...paper,
          date,
          ...(source.siteTitle ? { institution: { name: source.siteTitle } } : {}),
        },
      };
  const summary: DepositSummary = {
    contentType: body.contentType,
    title,
    subtitle: paper.subtitle,
    date: utcDayFromDate(date),
    authors: contributors.authors,
    license,
    hasAbstract: !!abstract,
    citationCount: Object.keys(source.citations).length,
    journal: container && {
      title: container.journal.title,
      ...(container.journal.doi ? { doi: container.journal.doi } : {}),
    },
    ...(container || !source.siteTitle ? {} : { postingServer: source.siteTitle }),
  };
  return { ready: true, body, summary, batch, issues };
}
