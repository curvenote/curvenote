import type { ReactNode } from 'react';
import { DOI_CONTENT_TYPE_LABELS } from '@curvenote/scms-core';
import type { DepositSummary } from '../../backend/deposit/types.js';
import { formatPublicationDate } from '../../publicationDateCalendar.js';

type DetailRowProps = {
  label: string;
  children: ReactNode;
};

function DetailRow({ label, children }: DetailRowProps) {
  return (
    <div className="grid grid-cols-[10rem_1fr] gap-3 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

const authorList = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' });

type RegistrationDetailsProps = {
  prefix: string;
  summary: DepositSummary;
  contentTypeNote?: string;
};

export function RegistrationDetails({
  prefix,
  summary,
  contentTypeNote,
}: RegistrationDetailsProps) {
  return (
    <dl className="space-y-2">
      <DetailRow label="Work">{summary.title}</DetailRow>
      <DetailRow label="Authors">
        {summary.authors.length === 0
          ? 'None'
          : authorList.format(summary.authors.map((author) => author.name))}
      </DetailRow>
      <DetailRow label="Content type">
        {DOI_CONTENT_TYPE_LABELS[summary.contentType]}
        {contentTypeNote && (
          <span className="block mt-1 text-muted-foreground">{contentTypeNote}</span>
        )}
      </DetailRow>
      {summary.journal && (
        <DetailRow label="Journal">
          {summary.journal.title} ({summary.journal.doi})
        </DetailRow>
      )}
      <DetailRow label="Publication date">{formatPublicationDate(summary.date)}</DetailRow>
      <DetailRow label="Registration agency">Crossref</DetailRow>
      <DetailRow label="DOI prefix">{prefix}</DetailRow>
    </dl>
  );
}
