import { useState } from 'react';
import type { FetcherWithComponents } from 'react-router';
import { useFetcher } from 'react-router';
import { CircleCheck, CircleX, Loader2, TriangleAlert } from 'lucide-react';
import { cn, ui } from '@curvenote/scms-core';
import type { SiteJournalDTO } from '../../backend/doi/types.js';
import type { DoiActionData } from './doi.utils.js';
import { lookupStatus } from './journal.utils.js';
import type { LookupStatus } from './journal.utils.js';

type CrossrefJournalLookupProps = {
  journal: SiteJournalDTO | null;
  owner: string | null;
  prefix: string;
  fetcher: FetcherWithComponents<DoiActionData>;
  onCancel: () => void;
  onSetUpNew: (doi: string) => void;
};

const ABBREV_ERROR_ID = 'doi-journal-found-abbrev-error';
const UNAVAILABLE_TEXT = 'text-amber-700 dark:text-amber-400';

function StatusIcon({ status }: { status: LookupStatus }) {
  const className = 'absolute w-4 h-4 -translate-y-1/2 pointer-events-none right-3 top-1/2';
  switch (status.kind) {
    case 'loading':
      return (
        <Loader2 className={cn(className, 'animate-spin text-muted-foreground')} aria-hidden />
      );
    case 'found':
      return <CircleCheck className={cn(className, 'text-success')} aria-hidden />;
    case 'missing':
    case 'invalid':
      return <CircleX className={cn(className, 'text-destructive')} aria-hidden />;
    case 'unavailable':
      return <TriangleAlert className={cn(className, UNAVAILABLE_TEXT)} aria-hidden />;
    default:
      return null;
  }
}

export function CrossrefJournalLookup({
  journal,
  owner,
  prefix,
  fetcher,
  onCancel,
  onSetUpNew,
}: CrossrefJournalLookupProps) {
  const lookup = useFetcher<DoiActionData>();
  const [doi, setDoi] = useState(journal?.doi ?? '');
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [abbrevTitle, setAbbrevTitle] = useState(journal?.abbrevTitle ?? '');
  const status = lookupStatus({
    busy: lookup.state !== 'idle',
    data: lookup.data,
    submitted,
    doiField: doi,
    journal,
  });
  const found = status.kind === 'found' ? status.journal : null;
  const rejected = status.kind === 'missing' || status.kind === 'invalid';
  const saveError =
    fetcher.state === 'idle' && fetcher.data?.field ? fetcher.data.error : undefined;
  const abbrevError = fetcher.data?.field === 'abbrevTitle' && saveError !== undefined;
  const busy = lookup.state !== 'idle' || fetcher.state !== 'idle';
  return (
    <div className="flex flex-col gap-4">
      <lookup.Form method="POST" className="m-0 space-y-2" onSubmit={() => setSubmitted(doi)}>
        <input type="hidden" name="intent" value="lookup-journal" />
        <label htmlFor="doi-journal-lookup" className="block text-sm font-medium">
          Journal DOI
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <ui.Input
              id="doi-journal-lookup"
              name="doi"
              className={cn('pr-9 font-mono', found && 'border-success')}
              placeholder={`${prefix}/journal`}
              value={doi}
              onChange={(e) => setDoi(e.target.value)}
              disabled={busy}
              aria-invalid={rejected}
              aria-describedby="doi-journal-lookup-status"
            />
            <StatusIcon status={status} />
          </div>
          <ui.Button type="submit" variant="outline" disabled={busy || !doi.trim()}>
            Look up
          </ui.Button>
        </div>
        <div id="doi-journal-lookup-status" aria-live="polite" className="space-y-1 text-sm">
          {status.kind === 'loading' && (
            <p className="text-muted-foreground">Looking up at Crossref…</p>
          )}
          {rejected && <p className="text-destructive">{status.message}</p>}
          {status.kind === 'missing' && (
            <ui.Button
              type="button"
              variant="link"
              className="h-auto"
              onClick={() => onSetUpNew(doi.trim())}
            >
              Set it up as a new journal
            </ui.Button>
          )}
          {status.kind === 'unavailable' && <p className={UNAVAILABLE_TEXT}>{status.message}</p>}
          {found && <p className="sr-only">Found at Crossref.</p>}
        </div>
      </lookup.Form>
      {found && (
        <fetcher.Form method="POST" className="m-0 space-y-4">
          <input type="hidden" name="intent" value="update-journal" />
          <input type="hidden" name="title" value={found.title} />
          <input type="hidden" name="doi" value={found.doi} />
          <input type="hidden" name="issnElectronic" value={found.issnElectronic ?? ''} />
          <input type="hidden" name="issnPrint" value={found.issnPrint ?? ''} />
          <div className="space-y-2">
            <p className="text-sm">We found this journal at Crossref:</p>
            <div className="p-4 space-y-2 text-sm border rounded-sm border-stone-200 dark:border-stone-700">
              <div className="text-base font-medium">{found.title}</div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                <dt>Journal DOI</dt>
                <dd className="font-mono text-right">{found.doi}</dd>
                <dt>Electronic ISSN</dt>
                <dd className="font-mono text-right">{found.issnElectronic ?? '—'}</dd>
                <dt>Print ISSN</dt>
                <dd className="font-mono text-right">{found.issnPrint ?? '—'}</dd>
                <dt>Owner</dt>
                <dd className="text-right">{owner ? `${owner} · ${prefix}` : '—'}</dd>
              </dl>
            </div>
          </div>
          <p className="text-sm font-light">
            Title and ISSNs come from Crossref&apos;s record, so they can&apos;t be edited here.
          </p>
          <div className="space-y-2">
            <label htmlFor="doi-journal-found-abbrev" className="block text-sm font-medium">
              Abbreviated title (optional)
            </label>
            <ui.Input
              id="doi-journal-found-abbrev"
              name="abbrevTitle"
              value={abbrevTitle}
              onChange={(e) => setAbbrevTitle(e.target.value)}
              disabled={busy}
              aria-invalid={abbrevError}
              aria-describedby={abbrevError ? ABBREV_ERROR_ID : undefined}
            />
          </div>
          {saveError && (
            <p id={ABBREV_ERROR_ID} className="text-sm text-destructive">
              {saveError}
            </p>
          )}
          <div className="flex justify-end gap-3 pt-4 border-t border-stone-200 dark:border-stone-700">
            <ui.Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </ui.Button>
            <ui.StatefulButton type="submit" busy={fetcher.state !== 'idle'} overlayBusy>
              Use this journal
            </ui.StatefulButton>
          </div>
        </fetcher.Form>
      )}
      {!found && (
        <div className="flex justify-end pt-4 border-t border-stone-200 dark:border-stone-700">
          <ui.Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </ui.Button>
        </div>
      )}
    </div>
  );
}
