import { formatDate, VersionMenu } from '@curvenote/scms-core';
import type { Workflow } from '@curvenote/scms-core';

type MenuVersion = { id: string; status: string; date_created: string };

export function SubmissionVersionMenu({
  versions,
  viewingId,
  versionNumberById,
  workflow,
  basePath,
}: {
  versions: MenuVersion[];
  viewingId: string;
  versionNumberById: Record<string, number>;
  workflow: Workflow;
  basePath: string;
}) {
  return (
    <VersionMenu
      label="Choose submission version"
      viewingId={viewingId}
      hrefFor={(id) => `${basePath}/${id}`}
      versions={versions.map((version) => ({
        id: version.id,
        number: versionNumberById[version.id],
        detail: `${workflow.states[version.status]?.label ?? version.status} · ${formatDate(version.date_created)}`,
      }))}
    />
  );
}
