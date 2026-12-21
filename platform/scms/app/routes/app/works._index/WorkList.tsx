import { ui } from '@curvenote/scms-core';
import { WorkListItem } from './WorkListItem';
import type { WorkListCheckService } from './WorkCheckSummaries';
import { ROLE_LABELS } from './ClientListingHelpers';
import type { MyWorksItem } from './ClientListingHelpers';
import {
  MY_WORKS_LISTING_FILTERS,
  MY_WORKS_PAGING,
  MY_WORKS_ROLE_IDS,
  MY_WORKS_SORT_DEFAULT,
  MY_WORKS_SORTS,
} from './listingParams';

export type WorkListSite = { name: string; title: string };

/**
 * One page of My Works, in the loader's order. Search, the site and role filters, sort and paging
 * live in the URL.
 */
export function WorkList({
  items,
  page,
  perPage,
  total,
  sites,
  workflows,
  checkServices,
  hasChecksFeature,
  hasArchiveFeature,
}: {
  items: MyWorksItem[];
  page: number;
  perPage: number;
  total: number;
  sites: WorkListSite[];
  workflows: Record<string, any>;
  checkServices: WorkListCheckService[];
  hasChecksFeature: boolean;
  hasArchiveFeature: boolean;
}) {
  const filters = ui.useListingFilters(MY_WORKS_LISTING_FILTERS);

  const pagination = (
    <ui.ListingPagination
      page={page}
      perPage={perPage}
      total={total}
      paging={MY_WORKS_PAGING}
      noun="works"
    />
  );

  return (
    <div className="flex flex-col gap-2">
      <ui.ListingToolbar
        total={total}
        filters={MY_WORKS_LISTING_FILTERS}
        search={
          <ui.ListingSearchInput
            className="flex-1"
            placeholder="Search by title, authors, or DOI..."
            ariaLabel="Search works"
          />
        }
      >
        <ui.ListingFilter
          groups={[
            {
              paramKey: 'roles',
              title: 'Role',
              options: MY_WORKS_ROLE_IDS.map((id) => ({ id, name: ROLE_LABELS[id] })),
            },
            {
              paramKey: 'sites',
              title: 'Site',
              options: sites.map(({ name, title }) => ({ id: name, name: title || name })),
            },
          ]}
        />
        <ui.ListingSortMenu options={MY_WORKS_SORTS} defaultValue={MY_WORKS_SORT_DEFAULT} />
      </ui.ListingToolbar>
      {items.length === 0 ? (
        filters.active ? (
          <ui.ListingFilteredEmpty noun="works" filters={MY_WORKS_LISTING_FILTERS} />
        ) : (
          <div className="py-12 text-center text-muted-foreground">No items to show</div>
        )
      ) : (
        <>
          {pagination}
          <div className="overflow-hidden rounded-sm border bg-card">
            {items.map((work) => (
              <div key={work.id} className="w-full border-b last:border-b-0">
                <WorkListItem
                  work={work}
                  workflows={workflows}
                  checkServices={checkServices}
                  hasChecksFeature={hasChecksFeature}
                  hasArchiveFeature={hasArchiveFeature}
                />
              </div>
            ))}
          </div>
          {pagination}
        </>
      )}
    </div>
  );
}
