import { ContactCurvenote } from '../../components/ContactCurvenote.js';

export function JournalLockedNotice() {
  return (
    <ContactCurvenote
      message="These journal details are locked to keep future registrations consistent with Crossref."
      contactIf="you need a correction"
      title="Change journal details"
      prompt="What should change in the journal's title, DOI or ISSNs?"
    />
  );
}
