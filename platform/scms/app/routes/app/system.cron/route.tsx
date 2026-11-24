import type { Route } from './+types/route';
import { data, useFetcher, useRevalidator } from 'react-router';
import { useState, type FormEvent } from 'react';
import {
  withAppSystemContext,
  requireScopes,
  dbListCronJobs,
  dbDeleteCronJob,
  dbSetCronJobEnabled,
  dbGetCronJob,
  runCronJobNow,
  getCronTickStatus,
  getPgCronHealth,
  setCronTickUrl,
  assertAllowedCronTickUrl,
  pushCronTickSecretFromConfig,
  unscheduleJobQueueDrainBackup,
  rescheduleJobQueueDrainBackup,
  resolveScopedCronTargetUrl,
  getConfig,
  getCronEndpoints,
  registerExtensionJobs,
  type CronTickStatus,
  type PgCronHealth,
} from '@curvenote/scms-server';
import {
  PageFrame,
  PageViewsLayout,
  REPLACES_SECTION_MENU,
  shouldRevalidatePageView,
  SectionWithHeading,
  system,
  ui,
  usePageView,
  type PageView,
} from '@curvenote/scms-core';
import type { CronJob } from '@curvenote/scms-db';
import {
  Clock,
  KeyRound,
  CheckCircle,
  XCircle,
  AlertTriangle,
  RefreshCw,
  ListChecks,
  Settings2,
} from 'lucide-react';
import { CronJobListItem } from './CronJobListItem';
import { CreateCronJobForm } from './CreateCronJobForm';
import { handleCreateCronJob } from './actionHelpers.server';
import { extensions } from '../../../extensions/server';
import { extensions as clientExtensions } from '../../../extensions/client';
import type { CronJobListRow } from './types';

/** The cron jobs and the master tick's config, each a view in the page's own menu (`?tab=config`). */
const CRON_VIEWS: PageView[] = [
  { id: 'jobs', label: 'Cron jobs', icon: <ListChecks /> },
  { id: 'config', label: 'Config', icon: <Settings2 /> },
];

export const handle = REPLACES_SECTION_MENU;
export const shouldRevalidate = shouldRevalidatePageView;

async function enrichCronJobsForList(jobs: CronJob[]): Promise<CronJobListRow[]> {
  const config = await getConfig();
  return jobs.map((job) => {
    let resolvedTargetUrl: string | null = job.target_url;
    if (!resolvedTargetUrl && job.target_scope) {
      try {
        resolvedTargetUrl = resolveScopedCronTargetUrl(job.target_scope, config.api);
      } catch {
        resolvedTargetUrl = null;
      }
    }
    return { ...job, resolvedTargetUrl };
  });
}

export const meta: Route.MetaFunction = () => [
  { title: 'Cron - System Admin' },
  { name: 'description', content: 'Manage scheduled cron jobs and tick configuration' },
];

export async function loader(args: Route.LoaderArgs) {
  await withAppSystemContext(args, [system.cron.read]);
  const [jobs, tickStatus, pgCronHealth] = await Promise.all([
    dbListCronJobs(),
    getCronTickStatus(),
    getPgCronHealth(),
  ]);
  return { jobs: await enrichCronJobsForList(jobs), tickStatus, pgCronHealth };
}

/** Every intent of the screen asks for its one scope; an unknown intent keeps its 400. */
const INTENTS = new Set([
  'create',
  'toggle',
  'run-now',
  'delete',
  'update-endpoint',
  'push-secret',
  'cutover-drain-backup',
  'restore-drain-backup',
]);

export async function action(args: Route.ActionArgs) {
  const ctx = await withAppSystemContext(args, []);
  const form = await args.request.formData();
  const intent = String(form.get('intent') ?? '');
  // Before the try: a refusal is not an error to report
  if (INTENTS.has(intent)) requireScopes(ctx.user, [system.cron.manage]);

  // A caller's mistake (no id, a job that doesn't exist, a tick URL that isn't allowed) is a 4xx,
  // checked before the try, so only a failure of the work itself is a 500.
  if (intent === 'toggle' || intent === 'run-now' || intent === 'delete') {
    const id = String(form.get('id') ?? '');
    if (!id) return data({ ok: false, intent, error: 'Cron job id is required' }, { status: 400 });
    if (!(await dbGetCronJob(id))) {
      return data({ ok: false, intent, error: 'Cron job not found' }, { status: 404 });
    }
  }
  if (intent === 'update-endpoint') {
    try {
      assertAllowedCronTickUrl(String(form.get('url') ?? ''), (await getConfig()).api);
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Tick url is not allowed';
      return data({ ok: false, intent, error }, { status: 400 });
    }
  }

  try {
    if (intent === 'create') {
      return handleCreateCronJob(ctx, form, { cronEndpoints: getCronEndpoints(extensions) });
    }

    if (intent === 'toggle') {
      const id = String(form.get('id'));
      const enabled = form.get('enabled') === 'true';
      await dbSetCronJobEnabled(id, enabled);
      return data({ ok: true, intent });
    }

    if (intent === 'run-now') {
      const id = String(form.get('id'));
      await runCronJobNow(id, {
        cronEndpoints: getCronEndpoints(extensions),
        extensionJobs: registerExtensionJobs(extensions),
      });
      return data({ ok: true, intent });
    }

    if (intent === 'delete') {
      await dbDeleteCronJob(String(form.get('id')));
      return data({ ok: true, intent });
    }

    if (intent === 'update-endpoint') {
      await setCronTickUrl(String(form.get('url') ?? ''));
      return data({ ok: true, intent });
    }

    if (intent === 'push-secret') {
      await pushCronTickSecretFromConfig();
      return data({ ok: true, intent });
    }

    if (intent === 'cutover-drain-backup') {
      await unscheduleJobQueueDrainBackup();
      return data({ ok: true, intent });
    }

    if (intent === 'restore-drain-backup') {
      await rescheduleJobQueueDrainBackup();
      return data({ ok: true, intent });
    }
  } catch (err) {
    return data(
      { ok: false, intent, error: err instanceof Error ? err.message : 'Action failed' },
      { status: 500 },
    );
  }

  return data({ ok: false, error: 'Unknown intent' }, { status: 400 });
}

function SecretStatus({ status }: { status: CronTickStatus }) {
  if (!status.hasSecret) {
    return (
      <span className="inline-flex gap-1 items-center px-2 py-0.5 text-sm font-medium text-red-700 bg-red-50 rounded">
        <XCircle className="w-3.5 h-3.5" /> Not set
      </span>
    );
  }
  if (status.secretMatchesAppConfig) {
    return (
      <span className="inline-flex gap-1 items-center px-2 py-0.5 text-sm font-medium text-green-700 bg-green-50 rounded">
        <CheckCircle className="w-3.5 h-3.5" /> Matches app-config
      </span>
    );
  }
  return (
    <span className="inline-flex gap-1 items-center px-2 py-0.5 text-sm font-medium text-yellow-700 bg-yellow-50 rounded">
      <AlertTriangle className="w-3.5 h-3.5" /> Differs from app-config
    </span>
  );
}

function ConfigTab({
  tickStatus,
  pgCronHealth,
}: {
  tickStatus: CronTickStatus;
  pgCronHealth: PgCronHealth;
}) {
  const [url, setUrl] = useState(tickStatus.tickUrl ?? tickStatus.defaultTickUrl);
  const urlFetcher = useFetcher<{ ok: boolean; intent?: string; error?: string }>();
  const secretFetcher = useFetcher<{ ok: boolean; intent?: string; error?: string }>();
  const unscheduleFetcher = useFetcher<{ ok: boolean; intent?: string; error?: string }>();
  const restoreFetcher = useFetcher<{ ok: boolean; intent?: string; error?: string }>();
  const urlBusy = urlFetcher.state !== 'idle';
  const secretBusy = secretFetcher.state !== 'idle';
  const unscheduleBusy = unscheduleFetcher.state !== 'idle';
  const restoreBusy = restoreFetcher.state !== 'idle';
  const drainBackupScheduled = pgCronHealth.drainBackupScheduled;

  const handleSaveUrl = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) return;
    urlFetcher.submit({ intent: 'update-endpoint', url: trimmed }, { method: 'post' });
  };

  return (
    <div className="space-y-6">
      <section className="overflow-hidden bg-white rounded-lg border">
        <div className="flex gap-2 items-center px-4 py-3 bg-gray-50 border-b">
          <KeyRound className="w-4 h-4" />
          <h2 className="text-lg font-semibold">Tick config</h2>
        </div>
        <div className="p-4 space-y-4 text-sm">
          <urlFetcher.Form method="post" className="space-y-2" onSubmit={handleSaveUrl}>
            <ui.Label htmlFor="tick-url">Tick endpoint</ui.Label>
            <div className="flex gap-2">
              <ui.Input
                id="tick-url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={tickStatus.defaultTickUrl}
                className="font-mono text-xs max-w-xl"
              />
              <ui.Button type="submit" disabled={urlBusy || !url.trim()}>
                {urlBusy ? 'Saving…' : 'Save'}
              </ui.Button>
            </div>
            <p className="text-xs text-gray-500">
              Default:{' '}
              <code className="bg-gray-100 px-1 rounded dark:bg-gray-800">
                {tickStatus.defaultTickUrl}
              </code>
              . Path must be{' '}
              <code className="bg-gray-100 px-1 rounded dark:bg-gray-800">/v1/cron/tick</code>.
            </p>
            {urlFetcher.data && !urlFetcher.data.ok && (
              <p className="text-xs text-red-600">{urlFetcher.data.error}</p>
            )}
            {urlFetcher.data?.ok && urlFetcher.data.intent === 'update-endpoint' && (
              <p className="text-xs text-green-600">Endpoint saved.</p>
            )}
          </urlFetcher.Form>
          <div className="flex gap-2 items-center pt-2 border-t">
            <SecretStatus status={tickStatus} />
            <secretFetcher.Form method="post">
              <input type="hidden" name="intent" value="push-secret" />
              <ui.Button type="submit" variant="outline" size="sm" disabled={secretBusy}>
                {secretBusy ? 'Pushing…' : 'Push secret from app-config'}
              </ui.Button>
            </secretFetcher.Form>
          </div>
          {secretFetcher.data && !secretFetcher.data.ok && (
            <p className="text-xs text-red-600">{secretFetcher.data.error}</p>
          )}
          {secretFetcher.data?.ok && secretFetcher.data.intent === 'push-secret' && (
            <p className="text-xs text-green-600">Secret pushed from app-config.</p>
          )}
        </div>
      </section>

      <section className="overflow-hidden bg-white rounded-lg border">
        <div className="flex gap-2 items-center px-4 py-3 bg-gray-50 border-b">
          <Clock className="w-4 h-4" />
          <h2 className="text-lg font-semibold">pg_cron health</h2>
        </div>
        <div className="p-4 space-y-2 text-sm">
          {!pgCronHealth.available && (
            <p className="text-red-600">pg_cron extension not available in this database.</p>
          )}
          {pgCronHealth.available && (
            <ul className="space-y-1">
              <li>cron-tick scheduled: {pgCronHealth.cronTickScheduled ? 'yes' : 'no'}</li>
              <li>cron-tick active: {String(pgCronHealth.cronTickActive)}</li>
              <li>last run: {pgCronHealth.lastRunAt ?? '—'}</li>
              <li>last status: {pgCronHealth.lastRunStatus ?? '—'}</li>
              <li>drain backup scheduled: {pgCronHealth.drainBackupScheduled ? 'yes' : 'no'}</li>
            </ul>
          )}
          <div className="flex gap-2 pt-2">
            <unscheduleFetcher.Form method="post">
              <input type="hidden" name="intent" value="cutover-drain-backup" />
              <ui.Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={
                  unscheduleBusy || restoreBusy || !pgCronHealth.available || !drainBackupScheduled
                }
              >
                Unschedule drain backup
              </ui.Button>
            </unscheduleFetcher.Form>
            <restoreFetcher.Form method="post">
              <input type="hidden" name="intent" value="restore-drain-backup" />
              <ui.Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={
                  unscheduleBusy || restoreBusy || !pgCronHealth.available || drainBackupScheduled
                }
              >
                Restore drain backup
              </ui.Button>
            </restoreFetcher.Form>
          </div>
        </div>
      </section>
    </div>
  );
}

function JobsTab({ jobs }: { jobs: CronJobListRow[] }) {
  return (
    <div className="space-y-2">
      <CreateCronJobForm />

      <SectionWithHeading heading="Cron jobs" icon={Clock}>
        <div className="overflow-hidden bg-white rounded-sm border border-gray-200 dark:bg-gray-900 dark:border-gray-700">
          {jobs.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-gray-500 dark:text-gray-400">No cron jobs configured.</p>
            </div>
          ) : (
            jobs.map((job) => (
              <div
                key={job.id}
                className="flex flex-col gap-2 p-6 border-b border-gray-200 md:items-center md:flex-row md:gap-6 dark:border-gray-700 last:border-b-0"
              >
                <CronJobListItem job={job} />
              </div>
            ))
          )}
        </div>
      </SectionWithHeading>
    </div>
  );
}

export default function SystemCronPage({ loaderData }: Route.ComponentProps) {
  const revalidator = useRevalidator();
  const refreshing = revalidator.state !== 'idle';
  const view = usePageView(CRON_VIEWS);

  return (
    <PageViewsLayout
      title="Cron"
      icon="admin.cron"
      baseUrl="/app/system/cron"
      back={{ label: 'System Settings', url: '/app/system' }}
      views={CRON_VIEWS}
      current={view}
      extensions={clientExtensions}
    >
      <PageFrame title="Cron" description="DB-driven cron jobs and master tick configuration.">
        <div className="flex flex-wrap gap-2 justify-end items-center">
          <span className="text-xs text-muted-foreground">Page does not update automatically</span>
          <ui.Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => revalidator.revalidate()}
            disabled={refreshing}
          >
            <RefreshCw className={`w-4 h-4 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </ui.Button>
        </div>
        <div className="mt-4">
          {view === 'jobs' ? (
            <JobsTab jobs={loaderData.jobs} />
          ) : (
            <ConfigTab tickStatus={loaderData.tickStatus} pgCronHealth={loaderData.pgCronHealth} />
          )}
        </div>
      </PageFrame>
    </PageViewsLayout>
  );
}
