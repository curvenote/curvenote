import { z } from 'zod';
import { ui } from '@curvenote/scms-core';
import type { MessageListingQuery } from '@curvenote/scms-server';

export const MESSAGES_PAGING: ui.ListingPaging = { options: [25, 50, 100], defaultPerPage: 25 };

export const MESSAGES_FILTERS: ui.ListingFilters = {
  keys: ['q', 'statuses', 'types', 'modules', 'from', 'to'],
};

export const MESSAGES_SORT_DEFAULT = 'newest';

export const MESSAGES_SORTS: ui.ListingSortOption[] = [
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
];

const MessagesQuerySchema = z.object({
  page: ui.listingPageSchema,
  perPage: ui.listingPerPageSchema(MESSAGES_PAGING),
  q: ui.listingSearchQuerySchema,
  statuses: ui.listingCsvSchema,
  types: ui.listingCsvSchema,
  modules: ui.listingCsvSchema,
  from: ui.listingIsoDateSchema,
  to: ui.listingIsoDateSchema,
  sort: ui.listingSortSchema(['newest', 'oldest'], MESSAGES_SORT_DEFAULT),
});

export function parseMessagesQuery(searchParams: URLSearchParams): MessageListingQuery {
  return MessagesQuerySchema.parse(Object.fromEntries(searchParams));
}

/** Filter chip options for the values in `counts`, e.g. the statuses messages have. */
export function messageFacetOptions(counts: Record<string, number>): ui.MultiSelectChipOption[] {
  return Object.keys(counts)
    .sort()
    .map((value) => ({ id: value, name: value }));
}
