import { useRouteLoaderData } from 'react-router';
import { checkSummaryRows, ChecksGroup, scopes, ui } from '@curvenote/scms-core';
import type { loader as workLayoutLoader } from '../works.$workId/route';
import { useClientCheckServices } from '../works.$workId/useClientCheckServices';
import { useWorkVersion } from '../works.$workId/useWorkVersion';

type DraftIntegrityChecksProps = {
  workVersionId: string;
  siteTitle: string;
};

export function DraftIntegrityChecks({ workVersionId, siteTitle }: DraftIntegrityChecksProps) {
  const layout = useRouteLoaderData<typeof workLayoutLoader>('routes/app/works.$workId/route');
  const checkServices = useClientCheckServices();
  const { workVersion, workVersionNumberById } = useWorkVersion(workVersionId);
  if (!layout?.userScopes.includes(scopes.app.works.checks.feature)) {
    return null;
  }
  const runs = layout.checkServiceRunsByWorkVersionId[workVersionId] ?? [];
  const rows = workVersion ? checkSummaryRows(workVersion, runs, checkServices) : [];
  if (rows.length === 0) {
    return null;
  }
  return (
    <ChecksGroup
      title="Additional Checks"
      description={`Check results aren't sent to ${siteTitle} with your submission.`}
    >
      <div className="flex flex-col gap-1.5 px-4 py-3">
        {rows.map((row) => (
          <ui.CheckSummaryRow
            key={row.id}
            row={row}
            viewedWorkVersionId={workVersionId}
            versionNumberByVersionId={workVersionNumberById}
          />
        ))}
      </div>
    </ChecksGroup>
  );
}
