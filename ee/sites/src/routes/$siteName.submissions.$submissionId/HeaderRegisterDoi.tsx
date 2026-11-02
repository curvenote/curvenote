import { Suspense } from 'react';
import { Await, Link } from 'react-router';
import { ui } from '@curvenote/scms-core';
import type { DoiReadiness } from '../../backend/deposit/readiness.server.js';
import { RegisterDoiDialog } from './RegisterDoiDialog.js';
import { registrableReadiness, siteNeedsDoiSetup } from './RegisterDoi.utils.js';
import type { RegisterDoiDialogDetails } from './SubmissionDetails.utils.js';
import type { DoiRowState } from './types.js';

type HeaderDoiActionProps = {
  readiness: DoiReadiness;
  canRegister: boolean;
  details: RegisterDoiDialogDetails;
};

export function HeaderDoiAction({ readiness, canRegister, details }: HeaderDoiActionProps) {
  if (readiness.kind === 'blocked' && siteNeedsDoiSetup(readiness.issues)) {
    if (!details.setupUrl) {
      return null;
    }
    return (
      <ui.Button asChild variant="outline">
        <Link to={details.setupUrl}>Set up DOIs to register this article</Link>
      </ui.Button>
    );
  }
  const registrable = registrableReadiness(readiness, canRegister);
  if (!registrable) {
    return null;
  }
  return <RegisterDoiDialog readiness={registrable} {...details} placement="header" />;
}

type HeaderRegisterDoiProps = {
  doiRow: DoiRowState;
  /** site.doi.register + the DOI feature flag, as the DOI row gets it. */
  canRegister: boolean;
  details: RegisterDoiDialogDetails;
};

/** Register DOI in the page header, while the DOI row offers it. The row explains every other state. */
export function HeaderRegisterDoi({ doiRow, canRegister, details }: HeaderRegisterDoiProps) {
  if (doiRow.kind !== 'register') {
    return null;
  }
  return (
    <Suspense fallback={null}>
      <Await resolve={doiRow.readiness} errorElement={<></>}>
        {(readiness: DoiReadiness) => (
          <HeaderDoiAction readiness={readiness} canRegister={canRegister} details={details} />
        )}
      </Await>
    </Suspense>
  );
}
