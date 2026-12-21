import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CircleCheck, CircleDashed, GitBranch } from 'lucide-react';
import type { CheckServiceRunRow } from '../../../modules/extensions/checkServiceRun.js';
import type { CheckRow } from '../../../modules/extensions/checkRows.js';
import { cn } from '../../../utils/cn.js';
import { coerceToObjectOrNull } from '../../../utils/coerceToObject.js';
import { Badge } from '@curvenote/design/badge';
import { SimpleTooltip } from '../tooltip.js';
import { VersionTagBadge } from '../VersionTagBadge.js';

function asRecord(value: unknown): Record<string, unknown> | null {
  return coerceToObjectOrNull(value) as Record<string, unknown> | null;
}

function getNestedRecord(
  record: Record<string, unknown>,
  key: string,
): Record<string, unknown> | null {
  return asRecord(record[key]);
}

function formatScore(value: unknown): string | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return value > 0 && value <= 1 ? `${Math.round(value * 100)}%` : String(Math.round(value));
  }
  if (typeof value === 'string' && value.trim() !== '') return value;
  return null;
}

function getCheckScore(run: CheckServiceRunRow): string | null {
  const data = asRecord(run.data);
  if (!data) return null;
  const serviceData = getNestedRecord(data, 'serviceData') ?? data;
  const summary = getNestedRecord(serviceData, 'summary');
  const result = getNestedRecord(serviceData, 'result');
  const checks = getNestedRecord(serviceData, 'checks');
  const checksSummary = checks ? getNestedRecord(checks, 'summary') : null;
  return (
    formatScore(serviceData.score) ??
    formatScore(summary?.score) ??
    formatScore(result?.score) ??
    formatScore(checksSummary?.score)
  );
}

function serviceDataFromRun(run: CheckServiceRunRow | undefined): unknown {
  if (!run) return undefined;
  const data = asRecord(run.data);
  return data?.serviceData ?? undefined;
}

function CheckSummaryBadgeSlot({ children }: { children: ReactNode }) {
  const slotRef = useRef<HTMLSpanElement>(null);
  const [fullLabel, setFullLabel] = useState<string | undefined>();

  useLayoutEffect(() => {
    const text = slotRef.current?.textContent?.replace(/\s+/g, ' ').trim();
    setFullLabel(text || undefined);
  });

  const slot = (
    <span
      ref={slotRef}
      className={cn(
        'inline-flex min-w-0 max-w-[9rem] overflow-hidden',
        '[&_[data-slot=badge]]:max-w-full [&_[data-slot=badge]]:w-full [&_[data-slot=badge]]:!min-w-0',
        '[&_[data-slot=badge]]:shrink [&_[data-slot=badge]]:truncate [&_[data-slot=badge]]:justify-start',
      )}
    >
      {children}
    </span>
  );

  if (!fullLabel) return slot;

  return (
    <SimpleTooltip title={fullLabel} side="top" sideOffset={6}>
      {slot}
    </SimpleTooltip>
  );
}

export function CheckSummaryRow({
  row,
  viewedWorkVersionId,
  versionNumberByVersionId,
}: {
  row: CheckRow;
  viewedWorkVersionId: string;
  versionNumberByVersionId: Record<string, number>;
}) {
  const SummaryTitleComponent = row.service?.sectionSummaryTitleComponent;
  const SummaryBadgeComponent = row.service?.sectionSummaryBadgeComponent;
  const run = row.entry?.run;
  const metadata = serviceDataFromRun(run);
  const fallbackScore = run ? getCheckScore(run) : null;
  const runVersionNumber = row.entry
    ? versionNumberByVersionId[row.entry.workVersionId]
    : undefined;
  const isFromOtherVersion = row.entry != null && row.entry.workVersionId !== viewedWorkVersionId;
  return (
    <div className="flex gap-2 justify-between items-center p-2 rounded-md border bg-background border-border">
      <span className="flex min-w-0 flex-1 items-center overflow-hidden [&_img]:max-h-5 [&_img]:w-auto [&_img]:object-contain [&_svg]:max-h-5 [&_svg]:w-auto [&_*]:truncate">
        {SummaryTitleComponent && run ? (
          <SummaryTitleComponent metadata={metadata} />
        ) : (
          <span className="text-xs font-medium truncate">{row.name}</span>
        )}
      </span>
      {run ? (
        <span className="flex gap-1.5 items-center min-w-0 shrink">
          {isFromOtherVersion && runVersionNumber != null ? (
            <SimpleTooltip
              title={`Latest run was on version v${runVersionNumber}`}
              side="top"
              sideOffset={6}
            >
              <span className="inline-flex shrink-0">
                <VersionTagBadge
                  tag={`v${runVersionNumber}`}
                  titlePrefix="Version"
                  icon={GitBranch}
                  disableTooltip
                />
              </span>
            </SimpleTooltip>
          ) : null}
          <CheckSummaryBadgeSlot>
            {SummaryBadgeComponent ? (
              <SummaryBadgeComponent metadata={metadata} />
            ) : (
              <Badge variant="green">
                <CircleCheck data-icon="inline-start" aria-hidden />
                {fallbackScore ? `Score ${fallbackScore}` : 'Run'}
              </Badge>
            )}
          </CheckSummaryBadgeSlot>
        </span>
      ) : (
        <Badge variant="outline">
          <CircleDashed data-icon="inline-start" aria-hidden />
          Not run
        </Badge>
      )}
    </div>
  );
}
