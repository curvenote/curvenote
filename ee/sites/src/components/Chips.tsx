import { formatDate, formatToNow, ui } from '@curvenote/scms-core';
import type { SubmissionsListItemDTO } from '@curvenote/common';
import { FileText, History, Link2, Lock, LockOpen, Tag as TagIcon } from 'lucide-react';

export function HasPublishedVersion({
  date,
  disableTooltip,
}: {
  date?: string;
  disableTooltip?: boolean;
}) {
  return (
    <ui.SubmissionStatusBadge
      status="PUBLISHED"
      label="Published"
      title={
        disableTooltip || !date
          ? undefined
          : `latest published version was created on ${formatDate(date, 'yyyy-MM-dd')}`
      }
    />
  );
}

export function HasRetractedVersion({
  date,
  disableTooltip,
}: {
  date?: string;
  disableTooltip?: boolean;
}) {
  return (
    <ui.SubmissionStatusBadge
      status="RETRACTED"
      label="Retracted"
      title={
        disableTooltip || !date
          ? undefined
          : `This submission was retracted on ${formatDate(date, 'yyyy-MM-dd')}`
      }
    />
  );
}

export function Slug({ slug }: { slug?: string }) {
  if (!slug) return null;
  return (
    <ui.Badge variant="outline" title={slug}>
      <Link2 data-icon="inline-start" aria-hidden />
      Slug
    </ui.Badge>
  );
}

export function Collection({
  className = 'w-3 h-3',
  collection,
}: {
  className?: string;
  collection: SubmissionsListItemDTO['collection'];
}) {
  if (!collection) return null;
  const title = collection.content?.title ?? collection.slug;
  return (
    <ui.Badge
      variant="blue"
      title={`Collection - ${collection.open ? 'is open for submissions' : 'is now closed'}`}
    >
      {collection.open ? (
        <LockOpen data-icon="inline-start" className={className} aria-hidden />
      ) : (
        <Lock data-icon="inline-start" className={className} aria-hidden />
      )}
      <span>{title}</span>
    </ui.Badge>
  );
}

export function SubmissionKind({
  className,
  title,
  description,
}: {
  className?: string;
  title: string;
  description?: string;
}) {
  return (
    <ui.Badge variant="teal" title="Submission Kind">
      <FileText data-icon="inline-start" aria-hidden />
      <span className={className} title={description}>
        {title}
      </span>
    </ui.Badge>
  );
}

export function SubmissionAge({ date }: { date: string }) {
  return (
    <ui.Badge variant="secondary" title={`First submitted on ${formatDate(date, 'yyyy-MM-dd')}`}>
      <History data-icon="inline-start" aria-hidden />
      <span>{date ? `${formatToNow(date)} old` : 'Unknown age'}</span>
    </ui.Badge>
  );
}

export function Tag({ label, name }: { label: string; name: string }) {
  return (
    <ui.Badge variant="outline" title={name}>
      <TagIcon data-icon="inline-start" aria-hidden />
      {label}
    </ui.Badge>
  );
}

export function TagOverflow({ count, title }: { count: number; title: string }) {
  return (
    <ui.Badge variant="outline" title={title}>
      {`+${count}`}
    </ui.Badge>
  );
}
