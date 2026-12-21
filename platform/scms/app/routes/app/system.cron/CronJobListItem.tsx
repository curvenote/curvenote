import { CronJobTargetType, formatDatetime, ui } from '@curvenote/scms-core';
import { useEffect, useRef } from 'react';
import { CircleCheck, CircleX, Loader2, Power, PowerOff } from 'lucide-react';
import { useFetcher, useRevalidator } from 'react-router';
import type { CronJobListRow } from './types';
import { Spinner } from '@curvenote/design/spinner';

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-1 min-w-0">
      <span className="flex-shrink-0 text-sm font-medium text-foreground">{label}:</span>
      <span className="min-w-0 text-sm text-muted-foreground break-all">{children}</span>
    </div>
  );
}

function LastResultSummary({ job }: { job: CronJobListRow }) {
  if (!job.last_status && !job.last_error && job.last_run_ms == null) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {job.last_status ? (
        <ui.StatusBadge
          look={
            job.last_status === 'SUCCESS'
              ? { variant: 'green', icon: CircleCheck }
              : { variant: 'red', icon: CircleX }
          }
        >
          {job.last_status}
        </ui.StatusBadge>
      ) : null}
      {job.last_run_ms != null ? (
        <span className="text-xs text-muted-foreground">{job.last_run_ms} ms</span>
      ) : null}
      {job.last_error ? (
        <span className="text-xs text-destructive" title={job.last_error}>
          {job.last_error}
        </span>
      ) : null}
    </span>
  );
}

export function CronJobListItem({ job }: { job: CronJobListRow }) {
  const revalidator = useRevalidator();
  const runFetcher = useFetcher();
  const toggleFetcher = useFetcher();
  const deleteFetcher = useFetcher();
  const prevFetcherStates = useRef({
    run: runFetcher.state,
    toggle: toggleFetcher.state,
    delete: deleteFetcher.state,
  });

  useEffect(() => {
    let shouldRevalidate = false;
    const pairs = [
      ['run', runFetcher] as const,
      ['toggle', toggleFetcher] as const,
      ['delete', deleteFetcher] as const,
    ];
    for (const [key, fetcher] of pairs) {
      const prev = prevFetcherStates.current[key];
      if (prev !== 'idle' && fetcher.state === 'idle') {
        shouldRevalidate = true;
      }
      prevFetcherStates.current[key] = fetcher.state;
    }
    if (shouldRevalidate) {
      revalidator.revalidate();
    }
  }, [runFetcher.state, toggleFetcher.state, deleteFetcher.state, revalidator]);

  const isRunBusy = runFetcher.state !== 'idle' && runFetcher.formData?.get('id') === job.id;
  const isToggleBusy =
    toggleFetcher.state !== 'idle' && toggleFetcher.formData?.get('id') === job.id;
  const isDeleteBusy =
    deleteFetcher.state !== 'idle' && deleteFetcher.formData?.get('id') === job.id;

  return (
    <div className="flex flex-col w-full gap-3 lg:flex-row lg:gap-6">
      <div className="flex-1 min-w-0 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-lg font-medium text-foreground truncate">{job.name}</h3>
            {job.description ? (
              <p className="text-sm text-muted-foreground truncate">{job.description}</p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-1">
            {job.enabled ? (
              <ui.Badge variant="green">
                <Power data-icon="inline-start" aria-hidden /> Enabled
              </ui.Badge>
            ) : (
              <ui.Badge variant="grey">
                <PowerOff data-icon="inline-start" aria-hidden /> Disabled
              </ui.Badge>
            )}
            {job.running_since ? (
              <ui.Badge variant="blue">
                <Loader2 data-icon="inline-start" className="animate-spin" aria-hidden /> Running
              </ui.Badge>
            ) : null}
          </div>
        </div>

        <div className="grid gap-1.5 sm:grid-cols-2">
          <DetailRow label="Schedule">
            <span className="font-mono text-xs">{job.schedule}</span>
            {job.timezone && job.timezone !== 'UTC' ? (
              <span className="ml-1 text-xs text-muted-foreground">({job.timezone})</span>
            ) : null}
          </DetailRow>
          <DetailRow label="Next run">
            {job.next_run_at ? (
              <span className="text-xs">{formatDatetime(job.next_run_at)}</span>
            ) : (
              <span className="text-xs text-muted-foreground">—</span>
            )}
          </DetailRow>
          <DetailRow label="Last run at">
            {job.last_run_at ? (
              <span className="text-xs font-medium text-foreground">
                {formatDatetime(job.last_run_at)}
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">—</span>
            )}
          </DetailRow>
          <DetailRow label="Last result">
            <LastResultSummary job={job} />
          </DetailRow>
          <DetailRow label="Target type">{job.target_type}</DetailRow>
          {job.target_type === CronJobTargetType.HTTP ? (
            <>
              <DetailRow label="Target URL">
                {job.resolvedTargetUrl ?? job.target_url ?? (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
              </DetailRow>
              <DetailRow label="Scope">
                {job.target_scope ?? <span className="text-xs text-muted-foreground">—</span>}
              </DetailRow>
            </>
          ) : (
            <DetailRow label="Job type">
              {job.job_type ?? <span className="text-xs text-muted-foreground">—</span>}
            </DetailRow>
          )}
        </div>
      </div>

      <div className="flex flex-col items-start gap-2 lg:flex-shrink-0 lg:w-32">
        <span className="text-sm font-medium text-foreground">Actions:</span>
        <runFetcher.Form method="post">
          <input type="hidden" name="intent" value="run-now" />
          <input type="hidden" name="id" value={job.id} />
          <ui.Button
            type="submit"
            variant="outline"
            size="xs"
            disabled={isRunBusy}
            className="text-xs"
          >
            {isRunBusy && <Spinner data-icon="inline-start" />}
            Run now
          </ui.Button>
        </runFetcher.Form>
        <toggleFetcher.Form method="post">
          <input type="hidden" name="intent" value="toggle" />
          <input type="hidden" name="id" value={job.id} />
          <input type="hidden" name="enabled" value={String(!job.enabled)} />
          <ui.Button
            type="submit"
            variant="outline"
            size="xs"
            disabled={isToggleBusy}
            className="text-xs"
          >
            {isToggleBusy && <Spinner data-icon="inline-start" />}
            {job.enabled ? 'Disable' : 'Enable'}
          </ui.Button>
        </toggleFetcher.Form>
        <deleteFetcher.Form method="post">
          <input type="hidden" name="intent" value="delete" />
          <input type="hidden" name="id" value={job.id} />
          <ui.Button
            type="submit"
            variant="outline"
            size="xs"
            disabled={isDeleteBusy}
            className="text-xs"
          >
            {isDeleteBusy && <Spinner data-icon="inline-start" />}
            Delete
          </ui.Button>
        </deleteFetcher.Form>
      </div>
    </div>
  );
}
