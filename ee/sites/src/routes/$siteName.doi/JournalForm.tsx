import { useEffect, useState } from 'react';
import type { FetcherWithComponents } from 'react-router';
import { useFetcher } from 'react-router';
import { cn, ui } from '@curvenote/scms-core';
import { DOI_ERRORS } from '../../backend/doi/errors.js';
import type { JournalField, SiteJournalDTO } from '../../backend/doi/types.js';
import type { DoiActionData } from './doi.utils.js';
import { CrossrefJournalConflict } from './CrossrefJournalConflict.js';
import type { JournalConflict } from './CrossrefJournalConflict.js';
import { JournalLockedNotice } from './JournalLockedNotice.js';
import { LockedLabel } from './LockedLabel.js';
import { draftFromJournal, isJournalDraftDirty, resetWhenIdle } from './journal.utils.js';
import type { JournalPrefill } from './journal.utils.js';
import { Input } from '@curvenote/design/input';
import { Spinner } from '@curvenote/design/spinner';

type FieldSpec = {
  name: JournalField;
  label: string;
  placeholder: string;
  lockable: boolean;
  mono?: boolean;
  group?: 'issns' | 'doi';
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
    name: 'issnElectronic',
    label: 'Electronic ISSN',
    placeholder: '2049-3630',
    lockable: true,
    mono: true,
    group: 'issns',
  },
  {
    name: 'issnPrint',
    label: 'Print ISSN',
    placeholder: '0317-8471',
    lockable: true,
    mono: true,
    group: 'issns',
  },
  {
    name: 'doi',
    label: 'Journal DOI',
    placeholder: `${prefix}/journal`,
    lockable: true,
    mono: true,
    group: 'doi',
  },
];

const IDS_ERROR_ID = 'doi-journal-ids-error';

type JournalFormProps = {
  journal: SiteJournalDTO | null;
  prefill?: JournalPrefill;
  locked: boolean;
  prefix: string;
  onCurvenotePrefix?: boolean;
  fetcher: FetcherWithComponents<DoiActionData>;
  onCancel: () => void;
};

/** Owns the draft. The parent owns the fetcher, so its toast survives a remount after a save. */
export function JournalForm({
  journal,
  prefill,
  locked,
  prefix,
  onCurvenotePrefix = false,
  fetcher,
  onCancel,
}: JournalFormProps) {
  const [draft, setDraft] = useState(() => ({ ...draftFromJournal(journal), ...prefill }));
  const generator = useFetcher<DoiActionData>();
  useEffect(() => {
    if (generator.state !== 'idle' || !generator.data) {
      return;
    }
    const generated = generator.data.doi;
    if (generated) {
      setDraft((current) => ({ ...current, doi: generated }));
    } else if (generator.data.error) {
      ui.toastError(generator.data.error);
    }
  }, [generator.state, generator.data]);
  const [conflict, setConflict] = useState<JournalConflict | null>(null);
  const { reset } = fetcher;
  useEffect(() => {
    const refused = fetcher.state === 'idle' ? fetcher.data : undefined;
    if (refused?.matches && refused.error) {
      setConflict({ notice: refused.error, matches: refused.matches });
      reset();
    }
  }, [fetcher.state, fetcher.data, reset]);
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
        <Input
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
  let idsError = fieldError === 'journalIds';
  const hasIds = Boolean(draft.issnElectronic || draft.issnPrint || draft.doi);
  if (fetcher.data?.error === DOI_ERRORS.journalIdsMissing && hasIds) {
    idsError = false;
  }
  const doiField = fields.find((field) => field.group === 'doi')!;
  let idsHelp = 'Add the ISSNs if your journal has them.';
  if (onCurvenotePrefix) {
    idsHelp = 'Add the ISSNs if your journal has them, otherwise generate a DOI.';
  }
  if (conflict) {
    return (
      <CrossrefJournalConflict
        conflict={conflict}
        abbrevTitle={draft.abbrevTitle}
        fetcher={fetcher}
        onBack={() => {
          resetWhenIdle(fetcher);
          setConflict(null);
        }}
      />
    );
  }
  return (
    <fetcher.Form method="POST" className="m-0 space-y-4">
      <input type="hidden" name="intent" value="update-journal" />
      {fields.filter((field) => !field.group).map(renderField)}
      <div
        role="group"
        aria-labelledby="doi-journal-ids-label"
        aria-describedby={idsError ? IDS_ERROR_ID : 'doi-journal-ids-help'}
        className={cn('p-4 space-y-3 border rounded-sm', idsError && 'border-destructive')}
      >
        <div className="space-y-1">
          <p id="doi-journal-ids-label" className="text-sm font-medium">
            ISSN or journal DOI
          </p>
          {idsError ? (
            <p id={IDS_ERROR_ID} className="text-sm text-destructive">
              {fetcher.data?.error}
            </p>
          ) : (
            <p id="doi-journal-ids-help" className="text-sm text-muted-foreground">
              {idsHelp}
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {fields.filter((field) => field.group === 'issns').map(renderField)}
        </div>
        {onCurvenotePrefix && !locked ? (
          <div className="flex items-end gap-2">
            <div className="flex-1">{renderField(doiField)}</div>
            <ui.Button
              type="button"
              variant="outline"
              disabled={generator.state !== 'idle' || busy}
              onClick={() =>
                generator.submit({ intent: 'generate-journal-doi' }, { method: 'POST' })
              }
            >
              {generator.state !== 'idle' && <Spinner data-icon="inline-start" />}
              Generate
            </ui.Button>
          </div>
        ) : (
          renderField(doiField)
        )}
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
      <div className="flex justify-end pt-4 space-x-3 border-t">
        <ui.Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </ui.Button>
        <ui.Button type="submit" disabled={busy || !dirty}>
          {busy && <Spinner data-icon="inline-start" />}
          Save journal
        </ui.Button>
      </div>
    </fetcher.Form>
  );
}
