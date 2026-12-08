import type { ReactNode } from 'react';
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
    <div className="space-y-6">
      {showReadyAlert && <ReadyAlert warnings={general} />}
      <Section title="Authors">
        <AuthorTypes authors={summary.authors} {...authorAnswers} />
      </Section>
      <Section title="Registration details">
        <RegistrationDetails
          prefix={prefix}
          summary={summary}
          resolvesTo={resolvesTo}
          contentTypeNote={contentTypeNote}
        />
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
    </div>
  );
}
