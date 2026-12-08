import { useState } from 'react';
import type { FetcherWithComponents } from 'react-router';
import type { SiteJournalDTO } from '../../backend/doi/types.js';
import type { DoiActionData } from './doi.utils.js';
import { CrossrefJournalSearch } from './CrossrefJournalSearch.js';
import { JournalForm } from './JournalForm.js';
import { resetWhenIdle } from './journal.utils.js';
import type { JournalPath, JournalPrefill } from './journal.utils.js';

type JournalSetupProps = {
  journal: SiteJournalDTO | null;
  locked: boolean;
  prefix: string;
  onCurvenotePrefix?: boolean;
  siteTitle: string;
  fetcher: FetcherWithComponents<DoiActionData>;
  onCancel: () => void;
};

export function JournalSetup({
  journal,
  locked,
  prefix,
  onCurvenotePrefix,
  siteTitle,
  fetcher,
  onCancel,
}: JournalSetupProps) {
  const [openedWith] = useState(journal);
  const [path, setPath] = useState<JournalPath>('registered');
  const [prefill, setPrefill] = useState<JournalPrefill>({});
  const choosePath = (next: JournalPath) => {
    resetWhenIdle(fetcher);
    setPath(next);
  };
  return (
    <div className="space-y-4">
      {path === 'registered' && !locked ? (
        <CrossrefJournalSearch
          journal={openedWith}
          siteTitle={siteTitle}
          prefix={prefix}
          fetcher={fetcher}
          onCancel={onCancel}
          onSetUpNew={(next) => {
            setPrefill(next);
            choosePath('new');
          }}
        />
      ) : (
        <JournalForm
          journal={openedWith}
          prefill={prefill}
          locked={locked}
          prefix={prefix}
          onCurvenotePrefix={onCurvenotePrefix}
          fetcher={fetcher}
          onCancel={onCancel}
        />
      )}
    </div>
  );
}
