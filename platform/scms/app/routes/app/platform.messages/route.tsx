import type { Route } from './+types/route';
import {
  withAppPlatformAdminContext,
  dbCountMessages,
  dbGetMessageCounts,
  dbListMessages,
} from '@curvenote/scms-server';
import { PageFrame, ui } from '@curvenote/scms-core';
import { MessageList } from './MessageList';
import {
  MESSAGES_FILTERS,
  MESSAGES_PAGING,
  MESSAGES_SORT_DEFAULT,
  MESSAGES_SORTS,
  messageFacetOptions,
  parseMessagesQuery,
} from './messagesQuery';

export const meta: Route.MetaFunction = () => {
  return [
    { title: 'System Messages' },
    { name: 'description', content: 'System administration - Message processing logs' },
  ];
};

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppPlatformAdminContext(args);
  const query = parseMessagesQuery(new URL(args.request.url).searchParams);

  const [messages, total, counts] = await Promise.all([
    dbListMessages(query),
    dbCountMessages(query),
    dbGetMessageCounts(ctx),
  ]);

  return {
    messages,
    total,
    query,
    statuses: messageFacetOptions(counts.byStatus),
    types: messageFacetOptions(counts.byType),
    modules: messageFacetOptions(counts.byModule),
    earliestYear: counts.earliestDateCreated
      ? Number(counts.earliestDateCreated.slice(0, 4))
      : new Date().getFullYear(),
  };
}

export default function SystemMessagesPage({ loaderData }: Route.ComponentProps) {
  const { messages, total, query, statuses, types, modules, earliestYear } = loaderData;

  return (
    <PageFrame
      title="System Messages"
      description="Message processing logs and system events."
      className="mx-auto max-w-screen-xl"
    >
      <div className="flex flex-col gap-4">
        <ui.ListingToolbar total={total} filters={MESSAGES_FILTERS}>
          <ui.ListingSearchInput
            className="w-full sm:w-80"
            placeholder="Search by subject, sender, recipient or ID"
            ariaLabel="Search messages"
          />
          {/* Filters on their own row under the search, with the sort at its end */}
          <div className="flex w-full flex-wrap items-center gap-2">
            <ui.ListingMultiSelectChip
              paramKey="statuses"
              label="Status"
              allLabel="All"
              options={statuses}
              searchable={false}
            />
            <ui.ListingMultiSelectChip
              paramKey="types"
              label="Type"
              allLabel="All"
              options={types}
              searchable={false}
            />
            <ui.ListingMultiSelectChip
              paramKey="modules"
              label="Module"
              allLabel="All"
              options={modules}
              searchable={false}
            />
            <ui.ListingDateFilter
              label="Created"
              calendarBounds={ui.pastDateCalendarBounds(earliestYear)}
            />
            <ui.ListingSortMenu
              options={MESSAGES_SORTS}
              defaultValue={MESSAGES_SORT_DEFAULT}
              className="ml-auto"
            />
          </div>
        </ui.ListingToolbar>
        <MessageList messages={messages} />
        {total > 0 ? (
          <ui.ListingPagination
            page={query.page}
            perPage={query.perPage}
            total={total}
            paging={MESSAGES_PAGING}
          />
        ) : null}
      </div>
    </PageFrame>
  );
}
