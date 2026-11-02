import { Suspense } from 'react';
import type { ReactNode } from 'react';
import { Await } from 'react-router';
import { Link2 } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import type { DoiReadiness } from '../../backend/deposit/readiness.server.js';
import { Blocker, Blockers } from './Blockers.js';
import { RegisterDoiDialog } from './RegisterDoiDialog.js';
import {
  ASK_ADMIN_FOR_KIND,
  describeDoiBlockers,
  hasReadyOption,
  registrableReadiness,
} from './RegisterDoi.utils.js';

type NoteProps = {
  children: ReactNode;
};

function Note({ children }: NoteProps) {
  return <span className="text-sm text-muted-foreground">{children}</span>;
}

type NotRegisteredProps = {
  action: ReactNode;
  reason?: string;
};

function NotRegistered({ action, reason }: NotRegisteredProps) {
  return (
    <div className="flex gap-4 justify-between items-center w-full min-w-0">
      <div className="flex flex-col gap-1 items-start min-w-0">
        <ui.Badge variant="neutral" size="default">
          Not registered
        </ui.Badge>
        {reason && <Note>{reason}</Note>}
      </div>
      {action}
    </div>
  );
}

type RegisterUnavailableProps = {
  reason: string;
};

function RegisterUnavailable({ reason }: RegisterUnavailableProps) {
  return (
    <NotRegistered
      reason={reason}
      action={
        <ui.Button variant="outline" size="sm" disabled>
          <Link2 aria-hidden />
          Register DOI
        </ui.Button>
      }
    />
  );
}

type RegisterDoiStateProps = {
  readiness: DoiReadiness;
  resolvesTo: string;
  siteTitle: string;
  setupUrl?: string;
  canRegister: boolean;
};

export function RegisterDoiState({
  readiness,
  resolvesTo,
  siteTitle,
  setupUrl,
  canRegister,
}: RegisterDoiStateProps) {
  const registrable = registrableReadiness(readiness, canRegister);
  if (registrable) {
    return (
      <NotRegistered
        reason="Ready to register with Crossref"
        action={
          <RegisterDoiDialog
            readiness={registrable}
            siteTitle={siteTitle}
            resolvesTo={resolvesTo}
            setupUrl={setupUrl}
            placement="row"
          />
        }
      />
    );
  }
  switch (readiness.kind) {
    case 'ready':
      return <RegisterUnavailable reason="A site admin can register the DOI." />;
    case 'enable_kind': {
      const [first] = readiness.options;
      if (!hasReadyOption(readiness.options) && first.readiness.kind === 'blocked') {
        return (
          <Blockers blockers={describeDoiBlockers(first.readiness.issues)} setupUrl={setupUrl} />
        );
      }
      return <RegisterUnavailable reason={ASK_ADMIN_FOR_KIND} />;
    }
    case 'blocked': {
      const blockers = describeDoiBlockers(readiness.issues);
      if (blockers.kind === 'admin') {
        return <RegisterUnavailable reason={blockers.sentence} />;
      }
      return <Blockers blockers={blockers} setupUrl={setupUrl} />;
    }
    case 'not_published':
      return <Blocker>Publish this submission to register a DOI.</Blocker>;
    case 'rejected':
      return (
        <Blocker>
          This submission must be accepted and published before a DOI can be registered.
        </Blocker>
      );
    case 'unsupported_workflow':
      return <Note>DOI registration is not available for the workflow this collection uses.</Note>;
    case 'not_configured':
      return <Note>DOI registration is not configured on this deployment.</Note>;
    case 'unavailable':
      return <Note>Could not check the DOI requirements. Reload the page to try again.</Note>;
    default: {
      const _exhaustive: never = readiness;
      return _exhaustive;
    }
  }
}

type RegisterDoiProps = {
  readiness: Promise<DoiReadiness>;
  /** Public URL of the published work, where the DOI will point. */
  resolvesTo: string;
  /** Names the Site when Register DOI also turns on DOIs for the submission's kind. */
  siteTitle: string;
  /** DOI Registration page, linked when the site isn't set up; omit when the user can't open it. */
  setupUrl?: string;
  /** site.doi.register + the DOI feature flag; without it Register DOI shows disabled. */
  canRegister: boolean;
};

/** The DOI row when the work has no DOI yet. The check reads the CDN, so it streams in. */
export function RegisterDoi({
  readiness,
  resolvesTo,
  siteTitle,
  setupUrl,
  canRegister,
}: RegisterDoiProps) {
  const unavailable = (
    <Note>Could not check the DOI requirements. Reload the page to try again.</Note>
  );
  return (
    <Suspense fallback={<Note>Checking the DOI requirements…</Note>}>
      {/* loadDoiReadiness never rejects; this covers the stream being cut off. */}
      <Await resolve={readiness} errorElement={unavailable}>
        {(resolved: DoiReadiness) => (
          <RegisterDoiState
            readiness={resolved}
            resolvesTo={resolvesTo}
            siteTitle={siteTitle}
            setupUrl={setupUrl}
            canRegister={canRegister}
          />
        )}
      </Await>
    </Suspense>
  );
}
