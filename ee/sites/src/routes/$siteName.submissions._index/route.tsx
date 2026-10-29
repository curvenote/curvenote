import type { LoaderFunctionArgs, MetaFunction, ShouldRevalidateFunction } from 'react-router';
import { withAppSiteContext } from '@curvenote/scms-server';
import {
  getBrandingFromMetaMatches,
  joinPageTitle,
  PageFrame,
  site as siteScopes,
  ui,
} from '@curvenote/scms-core';
import { z } from 'zod';
import { dbCountSubmissionsForIndex, dbListSubmissionsForIndex } from './db.server.js';
import { formatSubmissionsIndexItems } from './format.server.js';
import { formatSubmissionListingSiteContext } from './site-context.format.server.js';
import type { SubmissionListingSiteContext } from './site-context.format.server.js';
import { SubmissionsListingToolbar } from './SubmissionsListingToolbar.js';
import { SubmissionsList } from './SubmissionsList.js';
import type { SubmissionsIndexPage } from './types.js';
import {
  LISTING_SORTS,
  LISTING_SORT_DEFAULT,
  LISTING_SORTS_AWAITING_DENORMALISATION,
  LISTING_STATUS_DEFAULT_IDS,
  LISTING_STATUS_IDS,
  type ListingQuery,
  type ListingSort,
  SUBMISSIONS_PAGING,
} from './listingParams.js';
import { SiteTrackEvent } from '../../analytics/events.js';
import { useSitesCrumb } from '../../sitesCrumb.js';

/**
 * Canonical URL contract for the submissions index listing.
 *
 *   page, perPage  — pagination
 *   q              — search text (matches title / authors / DOI); committed on Enter or blur
 *   sort           — one of LISTING_SORTS; disabled values silently coerce
 *                    to the default until the denormalisation slice lands
 *   kindIds        — CSV of SubmissionKind ids (multi-select chip)
 *   collectionIds  — CSV of Collection ids (multi-select chip)
 *   tagIds         — CSV of editorial Tag ids (multi-select chip). Unknown
 *                    ids are kept and match no extra rows.
 *   statuses       — CSV of newest-version statuses (LISTING_STATUS_OPTIONS).
 *                    Unknown ids are dropped silently so links survive enum
 *                    additions/removals. Absent means LISTING_STATUS_DEFAULT_IDS;
 *                    present-but-empty (`?statuses=`) means no status filter.
 *   from, to       — ISO yyyy-mm-dd window applied strictly to date_published.
 *                    Submissions whose date_published is NULL are excluded
 *                    when any window is active.
 *   unpublishedOnly  `?unpublishedOnly=1` returns only submissions with
 *                    date_published IS NULL. Mutually exclusive with
 *                    `from` / `to` (any range is ignored when set).
 */
const ListingQuerySchema = z.object({
  page: ui.listingPageSchema,
  perPage: ui.listingPerPageSchema(SUBMISSIONS_PAGING),
  q: ui.listingSearchQuerySchema,
  sort: z
    .enum(LISTING_SORTS)
    .catch(LISTING_SORT_DEFAULT)
    .default(LISTING_SORT_DEFAULT)
    .transform((value): ListingSort =>
      LISTING_SORTS_AWAITING_DENORMALISATION.has(value) ? LISTING_SORT_DEFAULT : value,
    ),
  kindIds: ui.listingCsvSchema,
  collectionIds: ui.listingCsvSchema,
  tagIds: ui.listingCsvSchema,
  statuses: ui
    .listingCsvWithDefaultSchema(LISTING_STATUS_DEFAULT_IDS)
    .transform((ids) => ids.filter((id) => LISTING_STATUS_IDS.has(id))),
  from: ui.listingIsoDateSchema,
  to: ui.listingIsoDateSchema,
  unpublishedOnly: ui.listingNoDateSchema,
});

// Compile-time check that the schema produces a value assignable to the
// canonical ListingQuery shape (defined in listingParams.ts so the type stays
// free of the zod dep and reusable from client components).
type SchemaListingQuery = z.infer<typeof ListingQuerySchema>;
const _assertListingQueryShape: SchemaListingQuery extends ListingQuery ? true : false = true;
void _assertListingQueryShape;

export interface ToolbarKindOption {
  id: string;
  name: string;
}

export interface ToolbarCollectionOption {
  id: string;
  name: string;
  default: boolean;
}

interface LoaderData {
  site: SubmissionListingSiteContext;
  submissions: SubmissionsIndexPage;
  defaultCollectionOnly: boolean;
  singleKindOnly: boolean;
  availableKinds: ToolbarKindOption[];
  availableCollections: ToolbarCollectionOption[];
  availableTags: ui.MultiSelectChipOption[];
}

export async function loader(args: LoaderFunctionArgs): Promise<LoaderData> {
  const ctx = await withAppSiteContext(args, [siteScopes.submissions.list], {
    redirectTo: '/app',
    redirect: true,
  });

  const url = new URL(args.request.url);
  const query = ListingQuerySchema.parse(Object.fromEntries(url.searchParams));

  const [rows, total] = await Promise.all([
    dbListSubmissionsForIndex(ctx, query),
    dbCountSubmissionsForIndex(ctx, query),
  ]);

  const availableKinds: ToolbarKindOption[] = (ctx.site.submissionKinds ?? []).map((kind) => ({
    id: kind.id,
    name: kind.name,
  }));
  const availableCollections: ToolbarCollectionOption[] = (ctx.site.collections ?? []).map(
    (collection) => ({
      id: collection.id,
      name: collection.name,
      default: collection.default,
    }),
  );
  const availableTags: ui.MultiSelectChipOption[] = (ctx.site.tags ?? []).map((tag) => ({
    id: tag.id,
    // Chip `name` is the popover label. Tag.name is the URL-safe slug.
    name: tag.label,
  }));
  const userSiteRole =
    ctx.user?.site_roles.find((siteRole) => siteRole.site_id === ctx.site.id)?.role || 'none';
  const collectionNameById = new Map(
    availableCollections.map((collection) => [collection.id, collection.name]),
  );
  const collectionFilter =
    query.collectionIds.length > 0
      ? query.collectionIds
          .map((collectionId) => collectionNameById.get(collectionId) ?? collectionId)
          .join(',')
      : 'all';

  await ctx.trackEvent(SiteTrackEvent.SITE_VIEWED, {
    siteName: ctx.site.name,
    siteType: ctx.site.private ? 'private' : 'public',
    userRole: userSiteRole,
    pageType: 'submissions_list',
    collectionFilter,
  });

  await ctx.analytics.flush();

  return {
    site: formatSubmissionListingSiteContext(ctx),
    submissions: {
      items: formatSubmissionsIndexItems(ctx, rows),
      page: query.page,
      perPage: query.perPage,
      total,
    },
    defaultCollectionOnly: availableCollections.length === 1 && availableCollections[0].default,
    singleKindOnly: availableKinds.length === 1,
    availableKinds,
    availableCollections,
    availableTags,
  };
}

/**
 * The status chip rewrites a bare URL to state its default (history replace).
 * That changes the URL but not the parsed query, so don't re-run the loader.
 */
export const shouldRevalidate: ShouldRevalidateFunction = ({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}) => {
  if (!formMethod && currentUrl.pathname === nextUrl.pathname) {
    const current = ListingQuerySchema.safeParse(Object.fromEntries(currentUrl.searchParams));
    const next = ListingQuerySchema.safeParse(Object.fromEntries(nextUrl.searchParams));
    if (
      current.success &&
      next.success &&
      JSON.stringify(current.data) === JSON.stringify(next.data)
    ) {
      return false;
    }
  }
  return defaultShouldRevalidate;
};

export const meta: MetaFunction<typeof loader> = ({ matches, loaderData }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('Submissions', loaderData?.site?.title, branding.title) }];
};

export default function Submissions({ loaderData }: { loaderData: LoaderData }) {
  const sitesCrumb = useSitesCrumb();
  const {
    site,
    submissions,
    defaultCollectionOnly,
    singleKindOnly,
    availableKinds,
    availableCollections,
    availableTags,
  } = loaderData;

  const breadcrumbs = [
    sitesCrumb,
    { label: site.title || site.name, href: `/app/sites/${site.name}` },
    { label: 'All Submissions', isCurrentPage: true },
  ];

  return (
    <PageFrame
      title="All Submissions"
      subtitle={<span>List, filter, search and view all submissions.</span>}
      breadcrumbs={breadcrumbs}
    >
      <SubmissionsListingToolbar
        className="mb-5"
        availableKinds={singleKindOnly ? [] : availableKinds}
        availableCollections={defaultCollectionOnly ? [] : availableCollections}
        availableTags={availableTags}
        totalResults={submissions.total}
      />
      <div className="flex flex-col gap-2">
        <ui.ListingPagination
          page={submissions.page}
          perPage={submissions.perPage}
          total={submissions.total}
          paging={SUBMISSIONS_PAGING}
        />
        <SubmissionsList
          siteName={site.name}
          items={submissions.items}
          showCollectionChip={!defaultCollectionOnly}
          showKindChip={!singleKindOnly}
        />
        <ui.ListingPagination
          page={submissions.page}
          perPage={submissions.perPage}
          total={submissions.total}
          paging={SUBMISSIONS_PAGING}
        />
      </div>
    </PageFrame>
  );
}
