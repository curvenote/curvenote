import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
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

type RegistrationDetailsProps = {
  prefix: string;
  summary: DepositSummary;
  resolvesTo: string;
  contentTypeNote?: string;
};

export function RegistrationDetails({
  prefix,
  summary,
  resolvesTo,
  contentTypeNote,
}: RegistrationDetailsProps) {
  return (
    <dl className="space-y-3">
      <DetailRow label="Work">{summary.title}</DetailRow>
      <DetailRow label="Content type">
        {DOI_CONTENT_TYPE_LABELS[summary.contentType]}
        {contentTypeNote && (
          <span className="block mt-1 text-muted-foreground">{contentTypeNote}</span>
        )}
      </DetailRow>
      {summary.journal && (
        <DetailRow label="Journal">
          {summary.journal.title}
          {summary.journal.doi && ` (${summary.journal.doi})`}
        </DetailRow>
      )}
      {summary.postingServer && (
        <DetailRow label="Posting server">{summary.postingServer}</DetailRow>
      )}
      <DetailRow label="Publication date">{formatPublicationDate(summary.date)}</DetailRow>
      <DetailRow label="Registration agency">Crossref</DetailRow>
      <DetailRow label="DOI prefix">{prefix}</DetailRow>
      <DetailRow label="Resolves to">
        <a
          href={resolvesTo}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex gap-1 items-start break-all text-primary hover:underline"
        >
          {resolvesTo}
          <ExternalLink className="mt-0.5 w-4 h-4 shrink-0" aria-hidden />
        </a>
      </DetailRow>
      <DetailRow label="Versioning">Points to the latest published version of the Work</DetailRow>
    </dl>
  );
}
