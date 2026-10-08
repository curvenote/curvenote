import { useState } from 'react';
import type { FetcherWithComponents } from 'react-router';
import { cn, ui } from '@curvenote/scms-core';
import type { SiteJournalDTO } from '../../backend/doi/types.js';
import type { DoiActionData } from './doi.utils.js';
import { CrossrefJournalLookup } from './CrossrefJournalLookup.js';
import { JournalForm } from './JournalForm.js';
import { initialJournalPath, resetWhenIdle } from './journal.utils.js';
import type { JournalPath } from './journal.utils.js';

type JournalSetupProps = {
  journal: SiteJournalDTO | null;
  locked: boolean;
  prefix: string;
  owner: string | null;
  onCurvenotePrefix: boolean;
  fetcher: FetcherWithComponents<DoiActionData>;
  onCancel: () => void;
};

const PATHS: { value: JournalPath; label: string; description: string }[] = [
  {
    value: 'registered',
    label: "Yes, it's registered",
    description: "We'll look it up and use Crossref's record.",
  },
  {
    value: 'new',
    label: "No, it's new",
    description: 'Crossref creates the journal with its first article.',
  },
];

export function JournalSetup({
  journal,
  locked,
  prefix,
  owner,
  onCurvenotePrefix,
  fetcher,
  onCancel,
}: JournalSetupProps) {
  const [openedWith] = useState(journal);
  const [path, setPath] = useState<JournalPath>(() => initialJournalPath(openedWith));
  const [newJournalDoi, setNewJournalDoi] = useState<string | undefined>();
  const choosePath = (next: JournalPath) => {
    resetWhenIdle(fetcher);
    setPath(next);
  };
  return (
    <div className="space-y-4">
      {onCurvenotePrefix && (
        <ui.SimpleAlert
          type="info"
          size="compact"
          message={`This journal ${locked ? 'is' : 'will be'} registered under Curvenote's Crossref prefix. If you move to your own prefix later, Crossref support has to transfer the journal before you can register new articles in it.`}
        />
      )}
      {!locked && (
        <div className="space-y-2">
          <div className="text-sm font-medium">
            Is this journal already registered with Crossref?
          </div>
          <ui.RadioGroup
            value={path}
            onValueChange={(next) => choosePath(next as JournalPath)}
            className="grid grid-cols-2 gap-3"
          >
            {PATHS.map((option) => (
              <label
                key={option.value}
                htmlFor={`doi-journal-path-${option.value}`}
                className={cn(
                  'flex items-start gap-3 p-3 border rounded-sm cursor-pointer',
                  path === option.value && 'border-primary bg-primary/5',
                )}
              >
                <ui.RadioGroupItem
                  value={option.value}
                  id={`doi-journal-path-${option.value}`}
                  className="mt-1"
                />
                <span className="space-y-1">
                  <span className="block text-sm font-medium">{option.label}</span>
                  <span className="block text-sm font-light">{option.description}</span>
                </span>
              </label>
            ))}
          </ui.RadioGroup>
        </div>
      )}
      {path === 'registered' && !locked ? (
        <CrossrefJournalLookup
          journal={openedWith}
          owner={owner}
          prefix={prefix}
          fetcher={fetcher}
          onCancel={onCancel}
          onSetUpNew={(doi) => {
            setNewJournalDoi(doi);
            choosePath('new');
          }}
        />
      ) : (
        <JournalForm
          journal={openedWith}
          doi={newJournalDoi}
          locked={locked}
          prefix={prefix}
          fetcher={fetcher}
          onCancel={onCancel}
        />
      )}
    </div>
  );
}
