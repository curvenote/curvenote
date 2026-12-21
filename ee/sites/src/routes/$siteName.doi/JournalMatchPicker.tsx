import { useState } from 'react';
import type { ReactNode } from 'react';
import type { FetcherWithComponents } from 'react-router';
import { ui } from '@curvenote/scms-core';
import { sameDoi } from '../../backend/crossref/doi.js';
import type { JournalMatchDTO } from '../../backend/doi/types.js';
import type { DoiActionData } from './doi.utils.js';
import { JournalMatchOption, unavailableReason } from './JournalMatchOption.js';
import { journalKey } from './journal.utils.js';
import { Input } from '@curvenote/design/input';
import { RadioGroup } from '@curvenote/design/radio-group';
import { Spinner } from '@curvenote/design/spinner';

const ABBREV_ERROR_ID = 'doi-journal-search-abbrev-error';

type JournalMatchPickerProps = {
  matches: JournalMatchDTO[];
  picked: string;
  onPick: (key: string) => void;
  initialAbbrevTitle: string;
  fetcher: FetcherWithComponents<DoiActionData>;
  moreOptions?: ReactNode;
  cancel: ReactNode;
  instead?: ReactNode;
};

/** Crossref's journals as radio cards; saving posts the picked one as the Site's journal. */
export function JournalMatchPicker({
  matches,
  picked,
  onPick,
  initialAbbrevTitle,
  fetcher,
  moreOptions,
  cancel,
  instead,
}: JournalMatchPickerProps) {
  const [abbrevTitle, setAbbrevTitle] = useState(initialAbbrevTitle);
  const match = matches.find((m) => !unavailableReason(m) && sameDoi(journalKey(m), picked));
  const saveError =
    fetcher.state === 'idle' && fetcher.data?.field ? fetcher.data.error : undefined;
  const abbrevError = fetcher.data?.field === 'abbrevTitle' && saveError !== undefined;
  return (
    <fetcher.Form method="POST" className="m-0 space-y-4">
      {match && (
        <>
          <input type="hidden" name="intent" value="update-journal" />
          <input type="hidden" name="title" value={match.title} />
          <input type="hidden" name="doi" value={match.doi ?? ''} />
          <input type="hidden" name="issnElectronic" value={match.issnElectronic ?? ''} />
          <input type="hidden" name="issnPrint" value={match.issnPrint ?? ''} />
        </>
      )}
      <RadioGroup
        value={match ? journalKey(match) : picked}
        onValueChange={onPick}
        className="gap-3"
      >
        {matches.map((m) => (
          <JournalMatchOption key={journalKey(m)} match={m} picked={m === match} />
        ))}
        {moreOptions}
      </RadioGroup>
      {match && (
        <div className="space-y-2">
          <label htmlFor="doi-journal-search-abbrev" className="block text-sm font-medium">
            Abbreviated title (optional)
          </label>
          <Input
            id="doi-journal-search-abbrev"
            name="abbrevTitle"
            value={abbrevTitle}
            onChange={(e) => setAbbrevTitle(e.target.value)}
            aria-invalid={abbrevError}
            aria-describedby={abbrevError ? ABBREV_ERROR_ID : undefined}
          />
        </div>
      )}
      {saveError && (
        <p id={ABBREV_ERROR_ID} className="text-sm text-destructive">
          {saveError}
        </p>
      )}
      {match && (
        <ui.SimpleAlert
          type="warning"
          size="compact"
          message={
            match.doi
              ? "The journal title, DOI and ISSNs can't be changed after your first article is registered."
              : "The journal title and ISSNs can't be changed after your first article is registered."
          }
        />
      )}
      <div className="flex justify-end gap-3 pt-4 border-t">
        {cancel}
        {instead ?? (
          <ui.Button type="submit" disabled={fetcher.state !== 'idle' || !match}>
            {fetcher.state !== 'idle' && <Spinner data-icon="inline-start" />}
            Use this journal
          </ui.Button>
        )}
      </div>
    </fetcher.Form>
  );
}
