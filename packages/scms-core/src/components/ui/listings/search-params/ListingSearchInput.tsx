import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { useListingNavigationPending, useListingSearchParams } from './useListingSearchParams.js';
import { CornerDownLeft } from 'lucide-react';
import { Kbd } from '@curvenote/design/kbd';
import { SearchField } from '../common/search-field.js';
import {
  LISTING_SEARCH_MAX_LENGTH,
  LISTING_SEARCH_MIN_LENGTH,
  setListingParam,
} from './listingUrlParams.js';

type ListingSearchInputProps = {
  className?: string;
  /** Says what the search matches. Defaults to the submission listings' fields. */
  placeholder?: string;
  ariaLabel?: string;
};

/** Trimmed value actually written to the URL, or '' when below the min length. */
function toEffective(value: string): string {
  return value.trim().length >= LISTING_SEARCH_MIN_LENGTH ? value.trim() : '';
}

/**
 * URL-bound search box for a listing, dispatched on Enter or blur.
 *
 * `q` in the URL is the source of truth. Local state mirrors it so typing feels
 * responsive, but nothing is pushed to the URL while typing. The search fires
 * when the user presses Enter or leaves the field (blur), which keeps history
 * clean and cuts loader hits to one per intentional query. Blur also commits a
 * cleared box, so deleting the text and clicking away strips `q`. A subtle
 * ↵ Enter affordance appears on the right while the input is "dirty" (differs
 * from the active search).
 *
 * Below `LISTING_SEARCH_MIN_LENGTH` (3) the URL carries no `q` (the route schema
 * enforces the same floor) so the loader takes the fast no-search path.
 */
export function ListingSearchInput({
  className,
  placeholder = 'Search by title, author, or DOI...',
  ariaLabel = 'Search submissions',
}: ListingSearchInputProps) {
  const [searchParams, setSearchParams] = useListingSearchParams();
  const inputId = useId();
  const submitted = searchParams.get('q') ?? '';
  const [value, setValue] = useState(submitted);
  const [isPending, startTransition] = useTransition();
  const loading = useListingNavigationPending();
  const lastSyncedRef = useRef(submitted);

  useEffect(() => {
    const urlValue = searchParams.get('q') ?? '';
    if (urlValue !== lastSyncedRef.current) {
      lastSyncedRef.current = urlValue;
      setValue(urlValue);
    }
  }, [searchParams]);

  const pushToUrl = (next: string) => {
    const effective = toEffective(next);
    lastSyncedRef.current = effective;
    startTransition(() => {
      setSearchParams((prev) => setListingParam(prev, 'q', effective || undefined), {
        replace: false,
        preventScrollReset: true,
      });
    });
  };

  const handleClear = () => {
    setValue('');
    pushToUrl('');
  };

  const handleBlur = () => {
    if (toEffective(value) !== lastSyncedRef.current) {
      pushToUrl(value);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      pushToUrl(value);
    } else if (event.key === 'Escape' && value.length > 0) {
      event.preventDefault();
      handleClear();
    }
  };

  const isDirty = value.trim() !== submitted && value.trim().length >= LISTING_SEARCH_MIN_LENGTH;

  return (
    <SearchField
      id={inputId}
      value={value}
      onValueChange={setValue}
      onClear={handleClear}
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
      maxLength={LISTING_SEARCH_MAX_LENGTH}
      placeholder={placeholder}
      aria-label={ariaLabel}
      pending={isPending || loading}
      className={className}
      end={
        isDirty ? (
          <Kbd className="hidden sm:inline-flex" aria-hidden>
            <CornerDownLeft />
            Enter
          </Kbd>
        ) : null
      }
    />
  );
}
