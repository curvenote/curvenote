import { useEffect, useState } from 'react';
import type { FetcherWithComponents } from 'react-router';
import { useFetcher } from 'react-router';
import { Loader2, Search } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import { normalizeDoi, sameDoi } from '../../backend/crossref/doi.js';
import type { SiteJournalDTO } from '../../backend/doi/types.js';
import type { DoiActionData } from './doi.utils.js';
import { JournalMatchOption } from './JournalMatchOption.js';
import { JournalSearchStatus } from './JournalSearchStatus.js';
import { searchStatus, withSavedJournal } from './journal.utils.js';
import type { SearchStatus } from './journal.utils.js';

type CrossrefJournalSearchProps = {
  journal: SiteJournalDTO | null;
  siteTitle: string;
  prefix: string;
  fetcher: FetcherWithComponents<DoiActionData>;
  onCancel: () => void;
  onSetUpNew: (doi?: string) => void;
};

const NEW = 'new';
const SEARCH_DELAY_MS = 300;
const ABBREV_ERROR_ID = 'doi-journal-search-abbrev-error';

function initialPick(journal: SiteJournalDTO | null): string {
  if (!journal) {
    return '';
  }
  if (journal.crossrefKnown) {
    return journal.doi;
  }
  return NEW;
}

export function CrossrefJournalSearch({
  journal,
  siteTitle,
  prefix,
  fetcher,
  onCancel,
  onSetUpNew,
}: CrossrefJournalSearchProps) {
  const search = useFetcher<DoiActionData>();
  const [query, setQuery] = useState(journal?.title ?? siteTitle);
  const [picked, setPicked] = useState(() => initialPick(journal));
  const [abbrevTitle, setAbbrevTitle] = useState(journal?.abbrevTitle ?? '');
  const trimmed = query.trim();
  const { submit } = search;
  useEffect(() => {
    if (!trimmed) {
      return;
    }
    const timer = setTimeout(() => {
      submit({ intent: 'search-journal', query: trimmed }, { method: 'POST' });
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [trimmed, submit]);

  const status: SearchStatus = trimmed
    ? searchStatus({ busy: search.state !== 'idle', data: search.data })
    : { kind: 'idle' };
  const matches = withSavedJournal(status.kind === 'results' ? status.matches : [], journal);
  const match = matches.find((m) => !m.takenByOtherSite && sameDoi(m.doi, picked));
  const saveError =
    fetcher.state === 'idle' && fetcher.data?.field ? fetcher.data.error : undefined;
  const abbrevError = fetcher.data?.field === 'abbrevTitle' && saveError !== undefined;
  return (
    <div className="flex flex-col gap-4">
      <div className="space-y-2">
        <label htmlFor="doi-journal-search" className="block text-sm font-medium">
          Search Crossref by journal name or DOI
        </label>
        <div className="relative">
          <Search
            className="absolute w-4 h-4 -translate-y-1/2 pointer-events-none left-3 top-1/2 text-muted-foreground"
            aria-hidden
          />
          <ui.Input
            id="doi-journal-search"
            className="pl-9 pr-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-describedby="doi-journal-search-status"
          />
          {status.kind === 'loading' && (
            <Loader2
              className="absolute w-4 h-4 -translate-y-1/2 pointer-events-none right-3 top-1/2 animate-spin text-muted-foreground"
              aria-hidden
            />
          )}
        </div>
        <div id="doi-journal-search-status" aria-live="polite">
          <JournalSearchStatus status={status} query={trimmed} prefix={prefix} />
        </div>
      </div>
      <fetcher.Form method="POST" className="m-0 space-y-4">
        {match && (
          <>
            <input type="hidden" name="intent" value="update-journal" />
            <input type="hidden" name="title" value={match.title} />
            <input type="hidden" name="doi" value={match.doi} />
            <input type="hidden" name="issnElectronic" value={match.issnElectronic ?? ''} />
            <input type="hidden" name="issnPrint" value={match.issnPrint ?? ''} />
          </>
        )}
        <ui.RadioGroup value={match?.doi ?? picked} onValueChange={setPicked} className="gap-3">
          {matches.map((m) => (
            <JournalMatchOption key={m.doi} match={m} picked={m === match} />
          ))}
          <div className="flex items-center gap-3 text-sm text-muted-foreground" aria-hidden>
            <span className="flex-1 border-t" />
            or
            <span className="flex-1 border-t" />
          </div>
          <label htmlFor="doi-journal-new" className="flex items-start gap-3 p-3 cursor-pointer">
            <ui.RadioGroupItem value={NEW} id="doi-journal-new" className="mt-1" />
            <span className="space-y-1">
              <span className="block text-sm font-medium">
                My journal isn&apos;t on Crossref yet
              </span>
              <span className="block text-sm font-light">
                Crossref creates it when you register your first article.
              </span>
            </span>
          </label>
        </ui.RadioGroup>
        {match && (
          <div className="space-y-2">
            <label htmlFor="doi-journal-search-abbrev" className="block text-sm font-medium">
              Abbreviated title (optional)
            </label>
            <ui.Input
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
            message="The journal title, DOI and ISSNs can't be changed after your first article is registered."
          />
        )}
        <div className="flex justify-end gap-3 pt-4 border-t border-stone-200 dark:border-stone-700">
          <ui.Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </ui.Button>
          {picked === NEW ? (
            <ui.Button type="button" onClick={() => onSetUpNew(normalizeDoi(query) ?? undefined)}>
              Continue without a journal
            </ui.Button>
          ) : (
            <ui.StatefulButton
              type="submit"
              busy={fetcher.state !== 'idle'}
              disabled={!match}
              overlayBusy
            >
              Use this journal
            </ui.StatefulButton>
          )}
        </div>
      </fetcher.Form>
    </div>
  );
}
