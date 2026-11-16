import { useState } from 'react';
import type { FetcherWithComponents } from 'react-router';
import type { SiteJournalDTO } from '../../backend/doi/types.js';
import type { DoiActionData } from './doi.utils.js';
import { CrossrefJournalSearch } from './CrossrefJournalSearch.js';
import { JournalForm } from './JournalForm.js';
import { resetWhenIdle } from './journal.utils.js';
import type { JournalPath } from './journal.utils.js';

type JournalSetupProps = {
  journal: SiteJournalDTO | null;
  locked: boolean;
  prefix: string;
  siteTitle: string;
  fetcher: FetcherWithComponents<DoiActionData>;
  onCancel: () => void;
};

export function JournalSetup({
  journal,
  locked,
  prefix,
  siteTitle,
  fetcher,
  onCancel,
}: JournalSetupProps) {
  const [openedWith] = useState(journal);
  const [path, setPath] = useState<JournalPath>('registered');
  const [newJournalDoi, setNewJournalDoi] = useState<string | undefined>();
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
