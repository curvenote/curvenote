import type { ReactNode } from 'react';
import { Calendar, Clock, Send } from 'lucide-react';
import { formatDate, formatDatetime, formatToNow } from '@curvenote/scms-core';
import { formatPublicationDate } from '../../publicationDateCalendar.js';

function DateMetaSeparator() {
  return <span className="hidden h-3 w-px bg-border sm:inline-block" aria-hidden />;
}

function DateMetaItem({
  icon,
  label,
  value,
  title,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  title?: string;
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1" title={title}>
      <span className="shrink-0 text-muted-foreground">{icon}</span>
      <span className="whitespace-nowrap text-muted-foreground">
        {label} {value}
      </span>
    </span>
  );
}

export function SubmissionListingDates({
  datePublished,
  dateFirstSubmitted,
  dateLastUpdated,
}: {
  datePublished?: string;
  dateFirstSubmitted: string;
  dateLastUpdated: string;
}) {
  return (
    <div className="flex flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-1">
      <DateMetaItem
        icon={<Calendar className="size-3.5" aria-hidden />}
        label="Published:"
        value={datePublished ? formatPublicationDate(datePublished) : 'not yet'}
      />
      <DateMetaSeparator />
      <DateMetaItem
        icon={<Send className="size-3.5" aria-hidden />}
        label="First submitted:"
        value={formatDate(dateFirstSubmitted)}
        title={formatDatetime(dateFirstSubmitted)}
      />
      <DateMetaSeparator />
      <DateMetaItem
        icon={<Clock className="size-3.5" aria-hidden />}
        label="Last updated:"
        value={formatToNow(dateLastUpdated, { addSuffix: true })}
        title={formatDatetime(dateLastUpdated)}
      />
    </div>
  );
}
