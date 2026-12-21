import { useFetcher } from 'react-router';
import { GitBranch } from 'lucide-react';
import { ui, useCheckMaintenanceBlocked } from '@curvenote/scms-core';
import { Spinner } from '@curvenote/design/spinner';

type RunCheckOnLatestVersionButtonProps = {
  /** POST target (extension checksActionPath or platform fallback). */
  actionPath: string;
  /** Latest non-draft work version id to run the check against. */
  workVersionId: string;
  checkServiceId: string;
  /** 1-based version number for the target work version (shown in the button). */
  versionNumber: number;
};

/**
 * Header action shown when a check service's latest run is from an older version.
 * Submits `intent=execute` for the given `workVersionId`, mirroring the "Run checks now"
 * CTA rendered inside extension activity placeholder panels.
 */
export function RunCheckOnLatestVersionButton({
  actionPath,
  workVersionId,
  checkServiceId,
  versionNumber,
}: RunCheckOnLatestVersionButtonProps) {
  const fetcher = useFetcher();
  const isBusy = fetcher.state !== 'idle';
  const { blocked, message } = useCheckMaintenanceBlocked(checkServiceId);

  return (
    <ui.MaintenanceTooltip enabled={blocked} message={message}>
      <fetcher.Form method="post" action={actionPath}>
        <input type="hidden" name="workVersionId" value={workVersionId} />
        <input type="hidden" name="checkServiceId" value={checkServiceId} />
        <input type="hidden" name="trigger" value="latest_version" />
        <ui.Button
          type="submit"
          variant="default"
          size="sm"
          name="intent"
          value="execute"
          disabled={isBusy || blocked}
          className="gap-1.5"
        >
          {isBusy && <Spinner data-icon="inline-start" />}
          <span className="inline-flex gap-1.5 items-center">
            <span>Check Latest Version</span>
            <ui.VersionTagBadge
              tag={`v${versionNumber}`}
              titlePrefix="Version"
              icon={GitBranch}
              compact
              emphasis="on-primary"
            />
          </span>
        </ui.Button>
      </fetcher.Form>
    </ui.MaintenanceTooltip>
  );
}
