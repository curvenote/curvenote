import type { ReactNode } from 'react';
import { formatDate, ui } from '@curvenote/scms-core';
import { SubmissionSiteHeader, type SubmissionSite } from './SubmissionSiteHeader';

export function SubmissionStatusCard({
  versionMenu,
  submittedAt,
  site,
  domain,
  workVersionLabel,
  tracker,
  children,
  footer,
}: {
  versionMenu: ReactNode;
  submittedAt: string;
  site: SubmissionSite;
  domain: string | null;
  workVersionLabel: string;
  tracker: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <ui.Card className="gap-0 py-0 rounded-lg divide-y shadow-md">
      <div className="p-4 sm:p-6">
        <SubmissionSiteHeader
          status={
            <>
              {versionMenu}
              <span>Submitted {formatDate(submittedAt)}</span>
            </>
          }
          site={site}
          domain={domain}
          workVersionLabel={workVersionLabel}
        />
        <div className="mt-8">{tracker}</div>
      </div>
      <div className="p-4 space-y-8 sm:p-6">{children}</div>
      {footer && <div className="p-4 text-sm sm:p-6 text-muted-foreground">{footer}</div>}
    </ui.Card>
  );
}
