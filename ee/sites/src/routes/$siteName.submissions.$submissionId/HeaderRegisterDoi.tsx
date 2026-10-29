import { Suspense } from 'react';
import { Await } from 'react-router';
import type { DoiReadiness } from '../../backend/deposit/readiness.server.js';
import { RegisterDoiDialog } from './RegisterDoiDialog.js';
import { registrableReadiness } from './RegisterDoi.utils.js';
import type { RegisterDoiDialogDetails } from './SubmissionDetails.utils.js';
import type { DoiRowState } from './types.js';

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
        {(readiness: DoiReadiness) => {
          const registrable = registrableReadiness(readiness, canRegister);
          if (!registrable) {
            return null;
          }
          return <RegisterDoiDialog readiness={registrable} {...details} placement="header" />;
        }}
      </Await>
    </Suspense>
  );
}
