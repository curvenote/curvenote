import type { DepositIssue } from '../../backend/deposit/types.js';

/** What the author adds to clear each missing-field issue; they share one "Add … " sentence. */
const MISSING_FIELDS: Record<string, string> = {
  missing_title: 'a title',
  missing_date: 'a publication date',
};

const CONTENT_NOT_FOUND =
  'Published content not found. Publish the submission again to register a DOI.';

/** Row copy for the other blocking codes; the mapper's own messages stay for logs. */
const ISSUE_SENTENCES: Record<string, string> = {
  no_cdn: CONTENT_NOT_FOUND,
  no_page: CONTENT_NOT_FOUND,
  not_found: CONTENT_NOT_FOUND,
};

/** Journal setup an admin fixes on DOI Registration. */
const JOURNAL_SETUP_SENTENCES: Record<string, string> = {
  journal_not_configured: 'Set up your journal in DOI Registration to register Journal Articles.',
  journal_doi_prefix_mismatch:
    "Your journal DOI doesn't use this Site's DOI prefix. Update it in DOI Registration to register Journal Articles.",
};

/** `setup` is fixed on DOI Registration, `action` labels the link there; `support` needs Curvenote. */
export type DoiBlockers =
  | { kind: 'setup'; sentence: string; action: string }
  | { kind: 'support'; sentence: string }
  | { kind: 'submission'; sentences: string[] };

function joinWithAnd(items: string[]): string {
  if (items.length <= 1) {
    return items.join('');
  }
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/**
 * The DOI row's copy for a blocked deposit. Site setup hides the rest, and so do a kind that
 * cannot receive DOIs and a missing or invalid journal setup: until those are fixed, fixing the
 * submission doesn't unblock anything.
 */
export function describeDoiBlockers(issues: DepositIssue[]): DoiBlockers {
  if (issues.some((issue) => issue.code === 'site_not_active')) {
    return { kind: 'setup', sentence: 'DOIs are not set up for this site.', action: 'Set up DOIs' };
  }
  const notEligible = issues.find((issue) => issue.code === 'kind_not_eligible');
  if (notEligible) {
    return { kind: 'setup', sentence: notEligible.message, action: 'Open DOI Registration' };
  }
  const journalSetup = issues.find((issue) => issue.code in JOURNAL_SETUP_SENTENCES);
  if (journalSetup) {
    return {
      kind: 'setup',
      sentence: JOURNAL_SETUP_SENTENCES[journalSetup.code],
      action: 'Open DOI Registration',
    };
  }
  if (issues.some((issue) => issue.code === 'site_url_missing')) {
    return {
      kind: 'support',
      sentence: "DOIs need a domain for this Site, and it doesn't have one yet.",
    };
  }
  const fields = issues.map((issue) => MISSING_FIELDS[issue.code]).filter(Boolean);
  const others = issues
    .filter((issue) => !(issue.code in MISSING_FIELDS))
    .map((issue) => ISSUE_SENTENCES[issue.code] ?? issue.message);
  const sentences = [...new Set(others)];
  if (fields.length > 0) {
    sentences.unshift(`Add ${joinWithAnd([...new Set(fields)])} to register a DOI.`);
  }
  return { kind: 'submission', sentences };
}
