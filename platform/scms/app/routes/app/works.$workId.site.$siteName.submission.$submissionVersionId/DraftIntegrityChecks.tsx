import { useRouteLoaderData } from 'react-router';
import { checkSummaryRows, ChecksGroup, scopes, ui } from '@curvenote/scms-core';
import type { loader as workLayoutLoader } from '../works.$workId/route';
import { useClientCheckServices } from '../works.$workId/useClientCheckServices';
import { useWorkVersion } from '../works.$workId/useWorkVersion';

type DraftIntegrityChecksProps = {
  workVersionId: string;
};

export function DraftIntegrityChecks({ workVersionId }: DraftIntegrityChecksProps) {
  const layout = useRouteLoaderData<typeof workLayoutLoader>('routes/app/works.$workId/route');
  const checkServices = useClientCheckServices();
  const { workVersion, workVersionNumberById } = useWorkVersion(workVersionId);
  if (!layout?.userScopes.includes(scopes.app.works.checks.feature)) {
    return null;
  }
  const runs = layout.checkServiceRunsByWorkVersionId[workVersionId] ?? [];
  const rows = workVersion ? checkSummaryRows(workVersion, runs, checkServices) : [];
  return (
    <ChecksGroup title="Integrity">
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">
          No integrity checks ran on this version.
        </p>
      ) : (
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
      )}
    </ChecksGroup>
  );
}
