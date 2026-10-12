import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { ui } from '@curvenote/scms-core';
import { readListingCsvParam, setListingCsvParam, type ListingParamKey } from './listingParams.js';

export type ListingMultiSelectOption = ui.MultiSelectChipOption;

type ListingMultiSelectChipProps = Omit<ui.MultiSelectChipProps, 'value' | 'onChange'> & {
  paramKey: ListingParamKey;
  /**
   * Ids selected when the URL has no `paramKey` param. The URL is rewritten
   * (history replace, no reload) to state them, and clearing writes an empty
   * param (`?statuses=`) so "All" is not mistaken for "use the default". The
   * route loader must apply the same default for its first response.
   */
  defaultValue?: readonly string[];
};

/**
 * URL adapter for `ui.MultiSelectChip`: the selection is a CSV search param
 * (`kindIds=a,b,c`), written through the `listingParams` helpers so `page`
 * resets on every change.
 *
 * Shared by SubmissionsKindFilter, SubmissionsCollectionFilter,
 * SubmissionsTagFilter and SubmissionsStatusFilter.
 */
export function ListingMultiSelectChip({
  paramKey,
  defaultValue = [],
  ...chipProps
}: ListingMultiSelectChipProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const hasParam = searchParams.has(paramKey);
  const value = hasParam ? readListingCsvParam(searchParams, paramKey) : defaultValue;
  const defaultCsv = defaultValue.join(',');

  useEffect(() => {
    if (hasParam || !defaultCsv) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(paramKey, defaultCsv);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  }, [hasParam, defaultCsv, paramKey, setSearchParams]);

  return (
    <ui.MultiSelectChip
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
