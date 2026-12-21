import { useEffect, useState } from 'react';
import type { FetcherWithComponents } from 'react-router';
import { useFetcher } from 'react-router';
import { Loader2, Search } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import { normalizeDoi } from '../../backend/crossref/doi.js';
import { normalizeIssn } from '../../backend/crossref/issn.js';
import type { JournalMatchDTO, SiteJournalDTO } from '../../backend/doi/types.js';
import type { DoiActionData } from './doi.utils.js';
import { unavailableReason } from './JournalMatchOption.js';
import { JournalMatchPicker } from './JournalMatchPicker.js';
import { JournalSearchStatus } from './JournalSearchStatus.js';
import { journalKey, searchStatus, withSavedJournal } from './journal.utils.js';
import type { JournalPrefill, SearchStatus } from './journal.utils.js';
import { Input } from '@curvenote/design/input';
import { RadioGroupItem } from '@curvenote/design/radio-group';

type CrossrefJournalSearchProps = {
  journal: SiteJournalDTO | null;
  siteTitle: string;
  prefix: string;
  fetcher: FetcherWithComponents<DoiActionData>;
  onCancel: () => void;
  onSetUpNew: (prefill: JournalPrefill) => void;
};

const NEW = 'new';
const SEARCH_DELAY_MS = 300;

function initialPick(journal: SiteJournalDTO | null): string {
  if (!journal) {
    return '';
  }
  if (journal.crossrefKnown) {
    return journalKey(journal);
  }
  return NEW;
}

function onlyUsableKey(matches: JournalMatchDTO[]): string {
  if (matches.length !== 1 || unavailableReason(matches[0])) {
    return '';
  }
  return journalKey(matches[0]);
}

function prefillFrom(query: string): JournalPrefill {
  const doi = normalizeDoi(query);
  if (doi) {
    return { doi };
  }
  const issn = normalizeIssn(query);
  if (issn) {
    return { issnElectronic: issn };
  }
  return {};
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
  const pick = picked || onlyUsableKey(matches);
  return (
    <div className="flex flex-col gap-4">
      <div className="space-y-2">
        <label htmlFor="doi-journal-search" className="block text-sm font-medium">
          Search Crossref by journal name, DOI or ISSN
        </label>
        <div className="relative">
          <Search
            className="absolute w-4 h-4 -translate-y-1/2 pointer-events-none left-3 top-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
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
      <JournalMatchPicker
        matches={matches}
        picked={pick}
        onPick={setPicked}
        initialAbbrevTitle={journal?.abbrevTitle ?? ''}
        fetcher={fetcher}
        moreOptions={
          <>
            <div className="flex items-center gap-3 text-sm text-muted-foreground" aria-hidden>
              <span className="flex-1 border-t" />
              or
              <span className="flex-1 border-t" />
            </div>
            <label htmlFor="doi-journal-new" className="flex items-start gap-3 p-3 cursor-pointer">
              <RadioGroupItem value={NEW} id="doi-journal-new" className="mt-1" />
              <span className="space-y-1">
                <span className="block text-sm font-medium">
                  My journal isn&apos;t on Crossref yet
                </span>
                <span className="block text-sm font-light">
                  Crossref creates it when you register your first article.
                </span>
              </span>
            </label>
          </>
        }
        cancel={
          <ui.Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </ui.Button>
        }
        instead={
          pick === NEW ? (
            <ui.Button type="button" onClick={() => onSetUpNew(prefillFrom(query))}>
              Continue without a journal
            </ui.Button>
          ) : undefined
        }
      />
    </div>
  );
}
