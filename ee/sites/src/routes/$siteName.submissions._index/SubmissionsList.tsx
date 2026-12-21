import { ui } from '@curvenote/scms-core';
import type { SubmissionsIndexItem } from './types.js';
import { SubmissionsListItem } from './SubmissionsListItem.js';
import { SUBMISSION_LISTING_FILTERS } from './listingParams.js';

interface SubmissionsListProps {
  siteName: string;
  items: SubmissionsIndexItem[];
  showCollectionChip?: boolean;
  showKindChip?: boolean;
}

export function SubmissionsList({
  siteName,
  items,
  showCollectionChip,
  showKindChip,
}: SubmissionsListProps) {
  const filters = ui.useListingFilters(SUBMISSION_LISTING_FILTERS);

  if (items.length === 0) {
    if (filters.active) {
      return <ui.ListingFilteredEmpty noun="submissions" filters={SUBMISSION_LISTING_FILTERS} />;
    }
    return (
      <div className="py-12 text-center">
        <p className="text-muted-foreground">No submissions found.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col gap-3">
        {items.map((item) => (
          <SubmissionsListItem
            key={item.id}
            siteName={siteName}
            item={item}
            showCollectionChip={showCollectionChip}
            showKindChip={showKindChip}
          />
        ))}
      </div>
    </div>
  );
}
