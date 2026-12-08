import { useState } from 'react';
import type { FetcherWithComponents } from 'react-router';
import { ui } from '@curvenote/scms-core';
import type { JournalMatchDTO } from '../../backend/doi/types.js';
import { ContactCurvenote } from '../../components/ContactCurvenote.js';
import type { DoiActionData } from './doi.utils.js';
import { unavailableReason } from './JournalMatchOption.js';
import { JournalMatchPicker } from './JournalMatchPicker.js';
import { journalKey } from './journal.utils.js';

/** A save refused because Crossref already has the ISSN: its journals, offered instead. */
export type JournalConflict = { notice: string; matches: JournalMatchDTO[] };

type CrossrefJournalConflictProps = {
  conflict: JournalConflict;
  abbrevTitle: string;
  fetcher: FetcherWithComponents<DoiActionData>;
  onBack: () => void;
};

export function CrossrefJournalConflict({
  conflict,
  abbrevTitle,
  fetcher,
  onBack,
}: CrossrefJournalConflictProps) {
  const usable = conflict.matches.filter((m) => !unavailableReason(m));
  const [picked, setPicked] = useState(() => (usable[0] ? journalKey(usable[0]) : ''));
  return (
    <div className="flex flex-col gap-4">
      <ui.SimpleAlert type="info" size="compact" message={conflict.notice} />
      {usable.length === 0 && (
        <ContactCurvenote
          message="None of these journals can be used by this Site."
          contactIf="this is your journal"
          title="Set up the journal at Crossref"
          prompt="Which journal is it, and how is it registered at Crossref?"
        />
      )}
      <JournalMatchPicker
        matches={conflict.matches}
        picked={picked}
        onPick={setPicked}
        initialAbbrevTitle={abbrevTitle}
        fetcher={fetcher}
        cancel={
          <ui.Button type="button" variant="outline" onClick={onBack}>
            Back
          </ui.Button>
        }
      />
    </div>
  );
}
