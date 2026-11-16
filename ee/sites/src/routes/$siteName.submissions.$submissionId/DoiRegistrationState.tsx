import { Suspense } from 'react';
import { Await } from 'react-router';
import { AlertCircle, Clock, Loader2, RefreshCw, TriangleAlert } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import type {
  DoiFailureReason,
  SummaryLink,
  SummaryPart,
} from '../../backend/registration/failure.js';
import type { DoiReadiness } from '../../backend/deposit/readiness.server.js';
import { CurvenoteSupportLink } from '../../components/ContactCurvenote.js';
import { needsAuthorAnswers } from './AuthorTypes.utils.js';
import { DisabledDoiLink } from './DisabledDoiLink.js';
import { DoiLink } from './DoiLink.js';
import type { RegisterDoiFetcher } from './RegisterDoiFetcher.js';
import { RegisterDoiDialog } from './RegisterDoiDialog.js';
import type { DoiRegistrationView } from './types.js';
import { SUBMISSION_DETAIL_FORM_ACTIONS } from './SubmissionDetails.utils.js';
import type { RegisterDoiDialogDetails } from './SubmissionDetails.utils.js';

type RetryButtonProps = {
  fetcher: RegisterDoiFetcher;
};

function RetryButton({ fetcher }: RetryButtonProps) {
  const submitting = fetcher.state !== 'idle';
  return (
    <fetcher.Form method="post">
      <input type="hidden" name="formAction" value={SUBMISSION_DETAIL_FORM_ACTIONS.registerDoi} />
      <ui.Button type="submit" variant="secondary" size="sm" disabled={submitting}>
        <RefreshCw className={submitting ? 'animate-spin' : undefined} aria-hidden />
        Retry
      </ui.Button>
    </fetcher.Form>
  );
}

type RetryWithReadinessProps = RegisterDoiDialogDetails & {
  readiness: DoiReadiness;
  fetcher: RegisterDoiFetcher;
};

/** Retry opens the Register DOI dialog first when an author still needs Person or Organization. */
export function RetryWithReadiness({ readiness, fetcher, ...details }: RetryWithReadinessProps) {
  if (needsAuthorAnswers(readiness)) {
    return <RegisterDoiDialog placement="retry" readiness={readiness} {...details} />;
  }
  return <RetryButton fetcher={fetcher} />;
}

export type RetryDetails = RegisterDoiDialogDetails & {
  readiness?: Promise<DoiReadiness>;
};

type RetryProps = {
  retry: RetryDetails;
  fetcher: RegisterDoiFetcher;
};

function CheckingRetry() {
  return (
    <ui.Button variant="secondary" size="sm" disabled>
      <Loader2 className="animate-spin" aria-hidden />
      Retry
    </ui.Button>
  );
}

function Retry({ retry, fetcher }: RetryProps) {
  const oneClick = <RetryButton fetcher={fetcher} />;
  if (!retry.readiness) {
    return oneClick;
  }
  const { readiness, ...details } = retry;
  return (
    <Suspense fallback={<CheckingRetry />}>
      <Await resolve={readiness} errorElement={oneClick}>
        {(resolved: DoiReadiness) => (
          <RetryWithReadiness readiness={resolved} fetcher={fetcher} {...details} />
        )}
      </Await>
    </Suspense>
  );
}

type InProgressProps = {
  registration: Extract<DoiRegistrationView, { status: 'SUBMITTING' }>;
};

function InProgress({ registration }: InProgressProps) {
  if (registration.phase === 'waiting') {
    return (
      <div className="space-y-1">
        <div className="flex flex-wrap gap-2 items-center">
          <ui.Badge variant="primary" size="default" className="gap-1.5">
            <Clock className="w-4 h-4" aria-hidden />
            Waiting for Crossref
          </ui.Badge>
          <span className="text-sm">{registration.doi}</span>
        </div>
        <p className="text-sm text-muted-foreground">
          Crossref has received the registration and is checking it. This usually takes a few
          minutes, but can take longer during Crossref maintenance. You can leave this page.
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <ui.Badge variant="primary" size="default" className="gap-1.5">
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
        Registration in progress
      </ui.Badge>
      <p className="text-sm text-muted-foreground">
        {registration.retried ? 'Resubmitting to Crossref…' : 'Sending to Crossref…'}
      </p>
    </div>
  );
}

type RegisteredProps = {
  registration: Extract<DoiRegistrationView, { status: 'REGISTERED' }>;
};

function RegisteredDoi({ registration }: RegisteredProps) {
  if (registration.doiOrgPending) {
    return <DisabledDoiLink doi={registration.doi} />;
  }
  return <DoiLink doi={registration.doi} />;
}

type WarningProps = { warning?: string };

function WarningBadge({ warning }: WarningProps) {
  if (!warning) {
    return null;
  }
  return (
    <ui.Badge variant="warning" size="default" className="gap-1.5">
      <TriangleAlert className="w-4 h-4" aria-hidden />
      Registered with a warning
    </ui.Badge>
  );
}

function WarningNote({ warning }: WarningProps) {
  if (!warning) {
    return null;
  }
  return (
    <p className="text-sm text-muted-foreground">
      Crossref registered the DOI but reported: {warning}
    </p>
  );
}

function Registered({ registration }: RegisteredProps) {
  if (!registration.warning) {
    return <RegisteredDoi registration={registration} />;
  }
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2 items-center">
        <RegisteredDoi registration={registration} />
        <WarningBadge warning={registration.warning} />
      </div>
      <WarningNote warning={registration.warning} />
    </div>
  );
}

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 hover:no-underline';

function SummaryAnchor({ text, href }: SummaryLink) {
  const external = href.startsWith('http');
  return (
    <a
      href={href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      className={LINK_CLASS}
    >
      {text}
    </a>
  );
}

function SummaryItem({ part }: { part: SummaryPart }) {
  if (typeof part === 'string') {
    return part;
  }
  if ('support' in part) {
    return (
      <CurvenoteSupportLink {...part.support} className={LINK_CLASS}>
        {part.text}
      </CurvenoteSupportLink>
    );
  }
  return <SummaryAnchor {...part} />;
}

function FailureSummary({ summary }: DoiFailureReason) {
  return summary.map((part, index) => <SummaryItem key={index} part={part} />);
}

type UnsuccessfulProps = {
  registration: Extract<DoiRegistrationView, { status: 'FAILED' }>;
  canRegister: boolean;
  fetcher: RegisterDoiFetcher;
  retry: RetryDetails;
};

function Unsuccessful({ registration, canRegister, fetcher, retry }: UnsuccessfulProps) {
  const { reason } = registration;
  return (
    <div className="space-y-2">
      <ui.Badge variant="destructive" size="default" className="gap-1.5">
        <AlertCircle className="w-4 h-4" aria-hidden />
        {reason.heading}
      </ui.Badge>
      <p className="text-sm text-muted-foreground">
        <FailureSummary {...reason} />
      </p>
      {reason.detail && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            Show Crossref&apos;s message
          </summary>
          <pre className="p-2 mt-1 text-xs whitespace-pre-wrap break-words rounded bg-muted">
            {reason.detail}
          </pre>
        </details>
      )}
      {canRegister && <Retry retry={retry} fetcher={fetcher} />}
    </div>
  );
}

type DoiRegistrationStateProps = {
  registration: DoiRegistrationView;
  /** site.doi.register + the DOI feature flag; without it the state shows with no action. */
  canRegister: boolean;
  fetcher: RegisterDoiFetcher;
  /** What Retry needs to open the Register DOI dialog on a failed registration. */
  retry: RetryDetails;
};

/** The DOI row once a registration exists, one state per step Crossref reports. */
export function DoiRegistrationState({
  registration,
  canRegister,
  fetcher,
  retry,
}: DoiRegistrationStateProps) {
  switch (registration.status) {
    case 'SUBMITTING':
      return <InProgress registration={registration} />;
    case 'REGISTERED':
      return <Registered registration={registration} />;
    case 'FAILED':
      return (
        <Unsuccessful
          registration={registration}
          canRegister={canRegister}
          fetcher={fetcher}
          retry={retry}
        />
      );
  }
}
