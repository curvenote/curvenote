import { ui } from '@curvenote/scms-core';
import { publicationDateCalendarBounds } from '../../publicationDateCalendar.js';
import {
  LISTING_STATUS_DEFAULT_IDS,
  LISTING_STATUS_OPTIONS,
  LISTING_STATUS_PRESETS,
  SUBMISSION_LISTING_FILTERS,
} from './listingParams.js';
import type { ToolbarCollectionOption, ToolbarKindOption } from './route.js';
import { SubmissionsSearchHelp } from './SubmissionsSearchHelp.js';
import { SubmissionsSortButton } from './SubmissionsSortButton.js';

interface SubmissionsListingToolbarProps {
  /** Kinds the user can filter by. Empty on a single-kind site, which hides the section. */
  availableKinds: ToolbarKindOption[];
  /** Collections the user can filter by. Empty hides the section. */
  availableCollections: ToolbarCollectionOption[];
  /** Editorial tags the user can filter by. Empty hides the section. */
  availableTags: ui.MultiSelectChipOption[];
  /** Loader-provided total after applying current filters/search. */
  totalResults: number;
  className?: string;
}

const NO_PUBLISHED_DATE_OPTION = {
  label: 'No published date',
  triggerLabel: 'None set',
  paramKey: 'unpublishedOnly',
  description: (
    <>
      Showing submissions that have no <span className="mx-1 font-medium">date_published</span> set.
    </>
  ),
};

/**
 * The submissions listing's bar: the search and its help, then the one Filter (kind, collection,
 * tags, status and published date) and the sort at its end. Each control reads and writes its own
 * URL param through the listing URL helpers. Status is filtered by the newest version's status,
 * as the listing card shows it, and starts on `LISTING_STATUS_DEFAULT_IDS` (the loader applies the
 * same default).
 */
export function SubmissionsListingToolbar({
  availableKinds,
  availableCollections,
  availableTags,
  totalResults,
  className,
}: SubmissionsListingToolbarProps) {
  const groups: ui.ListingFilterGroup[] = [
    ...(availableKinds.length
      ? [{ paramKey: 'kindIds', title: 'Kind', options: availableKinds }]
      : []),
    ...(availableCollections.length
      ? [
          {
            paramKey: 'collectionIds',
            title: 'Collection',
            options: availableCollections.map(({ id, name }) => ({ id, name })),
          },
        ]
      : []),
    ...(availableTags.length
      ? [{ paramKey: 'tagIds', title: 'Tags', options: availableTags }]
      : []),
    {
      paramKey: 'statuses',
      title: 'Status',
      options: [...LISTING_STATUS_OPTIONS],
      presets: LISTING_STATUS_PRESETS,
      defaultValue: LISTING_STATUS_DEFAULT_IDS,
    },
  ];

  return (
    <ui.ListingToolbar
      total={totalResults}
      filters={SUBMISSION_LISTING_FILTERS}
      className={className}
      search={
        <>
          <ui.ListingSearchInput className="flex-1" />
          <SubmissionsSearchHelp />
        </>
      }
    >
      <ui.ListingFilter
        groups={groups}
        date={{
          title: 'Published',
          calendarBounds: publicationDateCalendarBounds(),
          noDateOption: NO_PUBLISHED_DATE_OPTION,
        }}
      />
      <SubmissionsSortButton />
    </ui.ListingToolbar>
  );
}
