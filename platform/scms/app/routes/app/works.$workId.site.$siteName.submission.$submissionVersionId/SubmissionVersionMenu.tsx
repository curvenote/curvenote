import { Link } from 'react-router';
import { ChevronDown, GitBranch } from 'lucide-react';
import { formatDate, ui } from '@curvenote/scms-core';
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
    <ui.Menu>
      <ui.MenuTrigger asChild>
        <ui.Button size="xs" className="gap-1.5" aria-label="Choose submission version">
          <GitBranch aria-hidden />v{versionNumberById[viewingId]}
          <ChevronDown aria-hidden />
        </ui.Button>
      </ui.MenuTrigger>
      <ui.MenuContent align="start" className="w-auto min-w-40">
        {versions.map((version) => (
          <ui.MenuItem key={version.id} asChild>
            <Link
              to={`${basePath}/${version.id}`}
              aria-current={version.id === viewingId ? 'page' : undefined}
              className="flex gap-3 justify-between whitespace-nowrap"
            >
              <span className="font-medium">v{versionNumberById[version.id]}</span>
              <span className="text-muted-foreground">
                {workflow.states[version.status]?.label ?? version.status} ·{' '}
                {formatDate(version.date_created)}
              </span>
            </Link>
          </ui.MenuItem>
        ))}
      </ui.MenuContent>
    </ui.Menu>
  );
}
