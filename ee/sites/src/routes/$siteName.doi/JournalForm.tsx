import { useState } from 'react';
import type { FetcherWithComponents } from 'react-router';
import { cn, ui } from '@curvenote/scms-core';
import type { JournalField, SiteJournalDTO } from '../../backend/doi/types.js';
import type { DoiActionData } from './doi.utils.js';
import { JournalLockedNotice } from './JournalLockedNotice.js';
import { LockedLabel } from './LockedLabel.js';
import { draftFromJournal, isJournalDraftDirty } from './journal.utils.js';

type FieldSpec = {
  name: JournalField;
  label: string;
  placeholder: string;
  lockable: boolean;
  mono?: boolean;
  paired?: boolean;
};

const fieldsFor = (prefix: string): FieldSpec[] => [
  { name: 'title', label: 'Journal title', placeholder: 'Journal of Examples', lockable: true },
  {
    name: 'abbrevTitle',
    label: 'Abbreviated title (optional)',
    placeholder: 'J. Ex.',
    lockable: false,
  },
  {
    name: 'doi',
    label: 'Journal DOI',
    placeholder: `${prefix}/journal`,
    lockable: true,
    mono: true,
  },
  {
    name: 'issnElectronic',
    label: 'Electronic ISSN (optional)',
    placeholder: '2049-3630',
    lockable: true,
    mono: true,
    paired: true,
  },
  {
    name: 'issnPrint',
    label: 'Print ISSN (optional)',
    placeholder: '0317-8471',
    lockable: true,
    mono: true,
    paired: true,
  },
];

type JournalFormProps = {
  journal: SiteJournalDTO | null;
  doi?: string;
  locked: boolean;
  prefix: string;
  fetcher: FetcherWithComponents<DoiActionData>;
  onCancel: () => void;
};

/** Owns the draft. The parent owns the fetcher, so its toast survives a remount after a save. */
export function JournalForm({ journal, doi, locked, prefix, fetcher, onCancel }: JournalFormProps) {
  const [draft, setDraft] = useState(() => ({
    ...draftFromJournal(journal),
    ...(doi ? { doi } : {}),
  }));
  const dirty = isJournalDraftDirty(journal, draft);
  const busy = fetcher.state !== 'idle';
  const fieldError = fetcher.state === 'idle' ? fetcher.data?.field : undefined;
  const renderField = (field: FieldSpec) => {
    const id = `doi-journal-${field.name}`;
    const errorId = `${id}-error`;
    const hasError = fieldError === field.name;
    const readOnly = locked && field.lockable;
    return (
      <div key={field.name} className="space-y-2">
        {readOnly ? (
          <LockedLabel htmlFor={id}>{field.label}</LockedLabel>
        ) : (
          <label htmlFor={id} className="block text-sm font-medium">
            {field.label}
          </label>
        )}
        <ui.Input
          id={id}
          name={field.name}
          className={cn(field.mono && 'font-mono')}
          placeholder={readOnly ? '—' : field.placeholder}
          value={draft[field.name]}
          onChange={(e) => setDraft({ ...draft, [field.name]: e.target.value })}
          readOnly={readOnly}
          disabled={busy}
          aria-invalid={hasError}
          aria-describedby={hasError ? errorId : undefined}
        />
        {hasError && (
          <p id={errorId} className="text-sm text-destructive">
            {fetcher.data?.error}
          </p>
        )}
      </div>
    );
  };
  const fields = fieldsFor(prefix);
  return (
    <fetcher.Form method="POST" className="m-0 space-y-4">
      <input type="hidden" name="intent" value="update-journal" />
      {fields.filter((field) => !field.paired).map(renderField)}
      <div className="grid grid-cols-2 gap-4">
        {fields.filter((field) => field.paired).map(renderField)}
      </div>
      {locked ? (
        <JournalLockedNotice />
      ) : (
        <ui.SimpleAlert
          type="warning"
          size="compact"
          message="This journal will be registered with its first article. Crossref creates a journal's record from the first Journal Article deposited into it, so nothing is sent until then. Check the title and ISSNs now: they lock after that deposit."
        />
      )}
      <div className="flex justify-end pt-4 space-x-3 border-t border-stone-200 dark:border-stone-700">
        <ui.Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </ui.Button>
        <ui.StatefulButton type="submit" disabled={!dirty} busy={busy} overlayBusy>
          Save journal
        </ui.StatefulButton>
      </div>
    </fetcher.Form>
  );
}
