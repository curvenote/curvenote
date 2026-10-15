import { useState } from 'react';
import { ChevronDown, ShieldCheck } from 'lucide-react';
import type { ClientExtensionCheckService } from '@curvenote/scms-core';
import type { CheckServiceRunRow } from '../works.$workId/checkServiceRun.shared';
import { getCheckRunSummaryByKind } from '../works.$workId/checkServiceRunSummaries';
import { getCheckRows } from '../works.$workId/checkRows';
import { CheckSummaryRow } from '../works.$workId/CheckSummaryRow';

export function SubmissionChecksSummary({
  workVersion,
  runs,
  checkServices,
  versionNumberByVersionId,
}: {
  workVersion: { id: string; date_created: string };
  runs: CheckServiceRunRow[];
  checkServices: ClientExtensionCheckService[];
  versionNumberByVersionId: Record<string, number>;
}) {
  const [open, setOpen] = useState(false);
  const { latestRunByServiceKind } = getCheckRunSummaryByKind([workVersion], {
    [workVersion.id]: runs,
  });
  const rows = getCheckRows(checkServices, latestRunByServiceKind).filter((row) => row.entry);
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No checks ran on this version.</p>;
  }
  return (
    <div className="space-y-2 opacity-80">
      <button
        type="button"
        className="inline-flex gap-2 items-center px-3 py-2 text-sm rounded-md border"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <ShieldCheck className="w-4 h-4" aria-hidden />
        <span className="font-medium">{rows.length} checks</span>
        <span className="text-muted-foreground">{open ? 'Hide' : 'Show'}</span>
        <ChevronDown className="w-4 h-4" aria-hidden />
      </button>
      {open && (
        <div className="space-y-1.5 max-w-xl">
          {rows.map((row) => (
            <CheckSummaryRow
              key={row.id}
              row={row}
              viewedWorkVersionId={workVersion.id}
              versionNumberByVersionId={versionNumberByVersionId}
            />
          ))}
        </div>
      )}
    </div>
  );
}
