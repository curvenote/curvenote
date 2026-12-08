import { e, journalArticleXml } from 'crossref-utils-sdk';
import type { JournalArticle } from 'crossref-utils-sdk';
import type { DepositJournal } from './types.js';

/** The SDK's journal_metadata writes no ISSN, so this one is built here, in the schema's order. */
function journalMetadataXml(journal: DepositJournal, journalUrl: string) {
  return e('journal_metadata', [
    e('full_title', journal.title),
    journal.abbrevTitle ? e('abbrev_title', journal.abbrevTitle) : undefined,
    journal.issnElectronic
      ? e('issn', { media_type: 'electronic' }, journal.issnElectronic)
      : undefined,
    journal.issnPrint ? e('issn', { media_type: 'print' }, journal.issnPrint) : undefined,
    journal.doi
      ? e('doi_data', [
          e('doi', journal.doi),
          e('resource', { content_version: 'vor' }, journalUrl),
        ])
      : undefined,
  ]);
}

export function journalDepositXml(
  journal: DepositJournal,
  journalUrl: string,
  article: JournalArticle,
) {
  return e('journal', [journalMetadataXml(journal, journalUrl), journalArticleXml(article)]);
}
