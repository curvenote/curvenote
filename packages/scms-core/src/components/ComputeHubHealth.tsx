import { useEffect } from 'react';
import { useFetcher } from 'react-router';
import { CircleCheck, CircleX } from 'lucide-react';
import * as ui from './ui/index.js';
import { formatDatetime } from '../utils/formatDate.js';
import type { ComputeHealth, ComputeHubKindValue } from '../utils/computeHub.js';
import { Spinner } from '@curvenote/design/spinner';

const HEALTHY: ui.BadgeLook = { variant: 'green', icon: CircleCheck };
const NOT_HEALTHY: ui.BadgeLook = { variant: 'red', icon: CircleX };

type HealthResponse = { health?: ComputeHealth; error?: { message?: string } };

/**
 * Checks a compute hub from SCMS and shows the result. It posts `intent: 'check-health'` to the
 * page's own action, with `hubId` for a registered hub, else `kind` and `url` (System > Compute
 * Hubs only, before a hub is registered). Each check has its own fetcher, so several hubs can be
 * checked at once.
 */
export function ComputeHubHealth({
  hubId,
  kind,
  url,
  auto = false,
  label = 'Check hub',
  compact = false,
}: {
  hubId?: string;
  kind: ComputeHubKindValue;
  url: string;
  /** Check once when shown, for a registered hub */
  auto?: boolean;
  label?: string;
  /** Only the verdict, latency and message, for a table row */
  compact?: boolean;
}) {
  const fetcher = useFetcher<HealthResponse>();
  const busy = fetcher.state !== 'idle';
  const check = () =>
    fetcher.submit(
      hubId ? { intent: 'check-health', hubId } : { intent: 'check-health', kind, url },
      { method: 'POST', preventScrollReset: true },
    );

  useEffect(() => {
    if (auto && url) check();
    // A registered hub is checked once, when the page shows it
  }, [auto, hubId, kind, url]);

  // The result is for the hub that was checked; once the URL changes it no longer applies
  const health = fetcher.data?.health;
  const current = health && health.url === url && health.kind === kind ? health : undefined;
  const error = fetcher.data?.error?.message;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-3 items-center">
        <ui.Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy || !url}
          onClick={check}
        >
          {busy && <Spinner data-icon="inline-start" />}
          {label}
        </ui.Button>
        {current && !busy && (
          <ui.StatusBadge look={current.ok ? HEALTHY : NOT_HEALTHY}>
            {current.ok ? 'Healthy' : 'Not healthy'}
          </ui.StatusBadge>
        )}
        {current?.latencyMs !== undefined && !busy && (
          <span className="text-sm text-muted-foreground">{current.latencyMs} ms</span>
        )}
      </div>
      {error && !busy && <p className="text-sm text-destructive">{error}</p>}
      {current && !busy && (
        <div className="space-y-1 text-sm">
          <p className="text-sm">{current.message}</p>
          {!compact && current.checks && current.checks.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {current.checks.map((c) => (
                <li key={c.service}>
                  <ui.StatusBadge look={c.ok ? HEALTHY : NOT_HEALTHY}>
                    {c.service}: {c.ok ? 'ok' : 'failing'}
                  </ui.StatusBadge>
                </li>
              ))}
            </ul>
          )}
          {!compact && current.versions && (
            <p className="font-mono text-xs text-muted-foreground">
              {Object.entries(current.versions)
                .map(([name, version]) => `${name} ${version}`)
                .join(' · ')}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Checked {formatDatetime(current.checkedAt)}
          </p>
        </div>
      )}
    </div>
  );
}
