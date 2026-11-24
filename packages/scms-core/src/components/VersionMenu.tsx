import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronDown, GitBranch } from 'lucide-react';
import * as ui from './ui/index.js';

export type VersionMenuItem = {
  id: string;
  /** Shown as `v{number}`. */
  number: number;
  /** A line about the version beside its number, such as its status and date. */
  detail?: ReactNode;
};

/**
 * A small `v3 ⌄` button that opens a list of versions, each a link. The version being
 * viewed is marked as the current page.
 */
export function VersionMenu({
  versions,
  viewingId,
  hrefFor,
  label = 'Choose version',
}: {
  versions: VersionMenuItem[];
  viewingId: string;
  hrefFor: (id: string) => string;
  label?: string;
}) {
  const viewing = versions.find((version) => version.id === viewingId);
  return (
    <ui.Menu>
      <ui.MenuTrigger asChild>
        <ui.Button size="xs" className="gap-1.5" aria-label={label}>
          <GitBranch aria-hidden />v{viewing?.number}
          <ChevronDown aria-hidden />
        </ui.Button>
      </ui.MenuTrigger>
      <ui.MenuContent align="start" className="w-auto min-w-40">
        {versions.map((version) => (
          <ui.MenuItem key={version.id} asChild>
            <Link
              to={hrefFor(version.id)}
              aria-current={version.id === viewingId ? 'page' : undefined}
              className="flex gap-3 justify-between whitespace-nowrap"
            >
              <span className="font-medium">v{version.number}</span>
              {version.detail && <span className="text-muted-foreground">{version.detail}</span>}
            </Link>
          </ui.MenuItem>
        ))}
      </ui.MenuContent>
    </ui.Menu>
  );
}
