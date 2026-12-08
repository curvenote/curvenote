import type { DoiFailure } from './types.js';

export const DOI_ERRORS = {
  stale: 'Configuration changed, reload the page.',
  forbidden: 'Only a Curvenote system admin can do this.',
  customDisabled: 'Own DOI prefix is not enabled for this Site.',
  prefixFormat: 'Enter a DOI prefix such as 10.1234.',
  prefixIsCurvenote: "This is Curvenote's prefix. Choose Curvenote-managed registration instead.",
  prefixNotFound: 'Prefix not found at Crossref.',
  crossrefUnavailable: 'Crossref is unavailable, try again later. Nothing was saved.',
  roleFormat: 'Enter the Crossref role: letters, numbers, dashes or underscores.',
  roleRejected: 'Crossref rejected this role. Nothing was saved.',
  systemCredentials: "Curvenote's Crossref credentials failed. Nothing was saved.",
  pairTaken: 'This prefix and role are already linked to another Site. Nothing was saved.',
  hasRegistrations:
    'This Site has DOIs at Crossref or being registered, so its DOI setup cannot be unlinked or reset. Nothing was saved.',
  privateSiteHasRegistrations:
    'This Site has DOIs registered or being registered, so it cannot be made private: their DOIs would stop resolving. Contact Curvenote support if you need to change this. Nothing was saved.',
  unknownKind:
    'A Submission Kind on this page no longer exists. Reload the page. Nothing was saved.',
  kindsNeedJournal:
    'Set up the journal before mapping a Kind to Journal Article. Nothing was saved.',
  journalTitleMissing: 'Enter the journal title.',
  journalTitleTooLong: 'The journal title must be 255 characters or fewer.',
  journalAbbrevTooLong: 'The abbreviated title must be 150 characters or fewer.',
  journalDoiFormat: 'Enter a DOI such as 10.1234/journal.',
  issnFormat: 'Enter a valid ISSN such as 2049-3630.',
  issnSame: 'The print and electronic ISSNs must differ.',
  journalDoiTaken: 'This journal DOI is already used by another Site.',
  journalIdsMissing: 'Add an ISSN or a journal DOI.',
  journalIssnTaken: 'This ISSN is already used by another Site.',
  journalDoiGenerateCurvenoteOnly: "Only Sites on Curvenote's prefix can generate a journal DOI.",
  journalDoiGenerateFailed: "Couldn't generate a free journal DOI. Try again.",
  journalLocked:
    'These journal details are locked to keep future registrations consistent with Crossref. Contact Curvenote support if you need a correction. Nothing was saved.',
  journalBusy:
    'A Journal Article registration is in progress. Try again once it finishes. Nothing was saved.',
  journalRemoveBusy:
    'A Journal Article registration is in progress. Try again once it finishes. Nothing was removed.',
  journalRemoveLocked:
    "The Site type can't change once Crossref has received a Journal Article in this journal. Nothing was removed.",
} as const;

export const journalDoiPrefixMismatch = (prefix: string, onCurvenotePrefix: boolean) =>
  onCurvenotePrefix
    ? `The journal DOI must start with ${prefix}/.`
    : `The journal DOI must use your prefix ${prefix}.`;
export const journalDoiNotAJournal = (type: string) =>
  `This DOI is registered at Crossref as ${type}, not a journal.`;
export const journalIssnKnown = (issn: string) =>
  `Crossref already has a journal with ISSN ${issn}. Articles with this ISSN can only be registered in it, so this is the journal to use.`;
export const journalTitleMismatch = (title: string) => `Crossref has this journal as "${title}".`;
export const journalIssnMismatch = (issns: string[]) =>
  issns.length === 0
    ? 'Crossref has this journal with no ISSN. Leave both ISSNs empty.'
    : `Crossref has this journal with ISSN ${issns.join(' and ')}.`;

/** Another request changed or removed the row since the page loaded. */
export const STALE: DoiFailure = { ok: false, status: 409, error: DOI_ERRORS.stale };

export const journalKindsMapped = (titles: string[]) =>
  `Map these Kinds to another type first: ${titles.join(', ')}.`;

export const journalRemoveKindsMapped = (titles: string[]) =>
  `${journalKindsMapped(titles)} Nothing was removed.`;
