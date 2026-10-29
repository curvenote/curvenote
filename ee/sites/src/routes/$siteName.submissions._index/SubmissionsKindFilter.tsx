import { ui } from '@curvenote/scms-core';

interface SubmissionsKindFilterProps {
  kinds: ui.MultiSelectChipOption[];
  className?: string;
}

export function SubmissionsKindFilter({ kinds, className }: SubmissionsKindFilterProps) {
  if (kinds.length === 0) return null;
  return (
    <ui.ListingMultiSelectChip
      paramKey="kindIds"
      label="Kind"
      searchPlaceholder="Search kinds..."
      noResultsLabel="No matching kinds."
      options={kinds}
      className={className}
    />
  );
}
