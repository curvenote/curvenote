import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import type { DepositIssue, DepositSummary } from '../../backend/deposit/types.js';
import { AuthorTypes } from './AuthorTypes.js';
import { aboutAnAuthor, authorsAwaitingAnswer } from './AuthorTypes.utils.js';
import type { AuthorAnswersControl } from './AuthorTypes.utils.js';
import { ReadyAlert } from './ReadyAlert.js';
import { RegistrationDetails } from './RegistrationDetails.js';

type SectionProps = {
  title: string;
  children: ReactNode;
};

function Section({ title, children }: SectionProps) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

type RegistrationReviewProps = {
  prefix: string;
  summary: DepositSummary;
  warnings: DepositIssue[];
  resolvesTo: string;
  /** Turning DOIs on for the kind, shown under Content type. */
  contentTypeNote?: string;
  authorAnswers: AuthorAnswersControl;
};

/** What Crossref will receive for a ready registration, as the Register DOI dialog shows it. */
export function RegistrationReview({
  prefix,
  summary,
  warnings,
  resolvesTo,
  contentTypeNote,
  authorAnswers,
}: RegistrationReviewProps) {
  const awaiting = authorsAwaitingAnswer(summary.authors, authorAnswers.answers);
  const general = warnings.filter((issue) => !aboutAnAuthor(issue));
  const showReadyAlert = general.length > 0 || awaiting.length === 0;
  return (
    <>
      {showReadyAlert && <ReadyAlert warnings={general} />}
      <Section title="Authors">
        <AuthorTypes authors={summary.authors} {...authorAnswers} />
      </Section>
      <Section title="Registration details">
        <RegistrationDetails prefix={prefix} summary={summary} contentTypeNote={contentTypeNote} />
        <div className="text-sm">
          <p className="text-muted-foreground">DOI resolves to</p>
          <a
            href={resolvesTo}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex gap-1 items-start break-all text-primary hover:underline"
          >
            {resolvesTo}
            <ExternalLink className="mt-0.5 w-4 h-4 shrink-0" aria-hidden />
          </a>
        </div>
      </Section>
      <Section title="Versioning policy">
        <div className="text-sm">
          <p className="font-medium">DOI links to latest</p>
          <p className="mt-1 text-muted-foreground">
            The DOI links to the latest published version of the Work.
          </p>
        </div>
      </Section>
      <ui.SimpleAlert
        type="info"
        size="compact"
        message={
          <>
            Once registered, the DOI will <strong>permanently identify</strong> this Work.
            Registration metadata can be updated later.
          </>
        }
      />
    </>
  );
}
