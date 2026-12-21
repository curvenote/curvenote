import { useEffect } from 'react';
import { useListingNavigationPending, useListingSearchParams } from './useListingSearchParams.js';
import { MultiSelectChip, type MultiSelectChipProps } from '../../multi-select-chip.js';
import { parseListingCsv, setListingCsvParam } from './listingUrlParams.js';

type ListingMultiSelectChipProps = Omit<MultiSelectChipProps, 'value' | 'onChange'> & {
  paramKey: string;
  /**
   * Ids selected when the URL has no `paramKey` param. The URL is rewritten
   * (history replace, no reload) to state them, and clearing writes an empty
   * param (`?statuses=`) so "All" is not mistaken for "use the default". The
   * route loader must apply the same default for its first response.
   */
  defaultValue?: readonly string[];
};

/**
 * URL adapter for `MultiSelectChip`: the selection is a CSV search param
 * (`kindIds=a,b,c`), written through the `listingUrlParams` helpers so `page`
 * resets on every change.
 */
export function ListingMultiSelectChip({
  paramKey,
  defaultValue = [],
  ...chipProps
}: ListingMultiSelectChipProps) {
  const [searchParams, setSearchParams] = useListingSearchParams();
  const pending = useListingNavigationPending();
  const hasParam = searchParams.has(paramKey);
  const value = hasParam ? parseListingCsv(searchParams.get(paramKey)) : defaultValue;
  const defaultCsv = defaultValue.join(',');

  useEffect(() => {
    if (pending || hasParam || !defaultCsv) {
      return;
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(paramKey, defaultCsv);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  }, [pending, hasParam, defaultCsv, paramKey, setSearchParams]);

  return (
    <MultiSelectChip
      {...chipProps}
      value={value}
      onChange={(ids) =>
        setSearchParams(
          (prev) => setListingCsvParam(prev, paramKey, ids, { keepEmpty: defaultValue.length > 0 }),
          { replace: false, preventScrollReset: true },
        )
      }
    />
  );
}
