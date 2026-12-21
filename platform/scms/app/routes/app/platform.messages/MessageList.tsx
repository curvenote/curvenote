import { Link, useSearchParams } from 'react-router';
import { EmptyMessage, ui, formatDatetime } from '@curvenote/scms-core';
import type { MessageDTO } from '@curvenote/scms-server';
import { extractMessageEmailData } from './message-utils';
import { MessageStatusBadge, PmcReportedStatusBadge } from './MessageStatusBadge';
import { MESSAGES_FILTERS } from './messagesQuery';

function truncatePayload(payload: any): string {
  if (!payload) return 'No payload';

  const str = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return str.length > 100 ? `${str.substring(0, 100)}...` : str;
}

function MessageRow({ message }: { message: MessageDTO }) {
  const { subject, from, to, date, body } = extractMessageEmailData(message, {
    fallbackTo: 'Unknown',
    fallbackDate: 'Unknown',
    fallbackBody: 'Unknown',
  });

  return (
    <>
      {/* Message Info */}
      <div className="flex flex-col flex-1 gap-2 min-w-0">
        <div className="flex flex-col gap-1">
          <div>
            <Link
              to={`/app/platform/messages/${message.id}`}
              className="block flex-shrink-0 text-lg font-semibold text-link hover:underline"
            >
              {subject}
            </Link>
          </div>
          <div>
            {message.type === 'outbound_email' ? (
              <>
                To: {to || 'Unknown'}
                {from && ` (From: ${from})`}
              </>
            ) : (
              <>From: {from}</>
            )}
          </div>
          {date && (
            <div>
              {message.type === 'outbound_email' ? 'Sent' : 'Received'}: {formatDatetime(date)}
            </div>
          )}
          <div className="text-sm text-muted-foreground">
            <div>
              {message.type === 'outbound_email' ? 'Created' : 'Received'}:{' '}
              {formatDatetime(message.date_created)}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 my-2">
            <ui.Badge variant="outline">{message.module}</ui.Badge>
            <ui.Badge variant="outline">{message.type}</ui.Badge>
            <MessageStatusBadge type={message.type} status={message.status} />
            <PmcReportedStatusBadge module={message.module} results={message.results} />
          </div>
        </div>
        {body && (
          <div className="text-sm text-muted-foreground">
            <div className="overflow-hidden mt-1 font-mono text-xs">{truncatePayload(body)}</div>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex flex-shrink-0 justify-end w-32">
        <Link to={`/app/platform/messages/${message.id}`}>
          <ui.Button variant="outline" size="sm" className="w-full">
            View Details
          </ui.Button>
        </Link>
      </div>
    </>
  );
}

export function MessageList({ messages }: { messages: MessageDTO[] }) {
  const [searchParams] = useSearchParams();
  const filters = ui.useListingFilters(MESSAGES_FILTERS);

  if (messages.length === 0) {
    if (!filters.active && !searchParams.has('page')) {
      return <EmptyMessage message="No messages found in the system." />;
    }
    return <ui.ListingFilteredEmpty noun="messages" filters={MESSAGES_FILTERS} />;
  }

  return (
    <div className="overflow-hidden rounded-sm border bg-card">
      {messages.map((message) => (
        <div
          key={message.id}
          className="flex flex-col gap-2 p-6 border-b md:items-center md:flex-row md:gap-6 last:border-b-0"
        >
          <MessageRow message={message} />
        </div>
      ))}
    </div>
  );
}
