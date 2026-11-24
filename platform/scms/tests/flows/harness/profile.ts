/**
 * Server profiles for a spec, and the in-process side's view of the same config.
 *
 * The queue consumer (`drainOneJob` with `processJobMessage`, as POST /v1/jobs/push-to-drain runs
 * it) and the worker run in the test process, against the same `.app-config.test.yml`. A spec
 * calls `useServerProfile` in its `beforeAll`: the server is (re)started with the profile, and the
 * test process sets the same variables and applies them to its loaded config, so both sides read
 * the same flags. `overrideApi` then changes a flag on the in-process side only, for one test (as
 * the integration specs do), and restores it.
 */
import { getConfig } from '@curvenote/scms-server';
import {
  COMMON_ENV,
  PROFILES,
  PROFILE_VARIABLES,
  readServerState,
  startServer,
} from './server.mjs';

export type Profile = keyof typeof PROFILES;

/** The api config values a profile's variables stand for, as `.app-config.test.yml` maps them. */
function profileApiValues(env: Record<string, string | undefined>): Record<string, unknown> {
  return {
    tasksCallbackUrl: env.SCMS_TEST_TASKS_CALLBACK_URL ?? 'http://localhost:3031/v1',
    'machineTokenFormats.queue': env.SCMS_TEST_QUEUE_FORMAT ?? 'legacy',
    'machineTokenFormats.cron': env.SCMS_TEST_CRON_FORMAT ?? 'legacy',
    'machineTokenFormats.inProcess': env.SCMS_TEST_IN_PROCESS_FORMAT ?? 'legacy',
    'machineTokenFormats.jobs.CONVERTER_TASK': env.SCMS_TEST_CONVERTER_TASK_FORMAT ?? 'scoped',
    'platformIdentity.dispatch.CONVERTER_TASK': env.SCMS_TEST_CONVERTER_TASK_DISPATCH ?? 'both',
    'jobReaper.mode': env.SCMS_TEST_JOB_REAPER ?? 'off',
    notifyCapabilities: env.SCMS_TEST_NOTIFY_CAPABILITIES ?? 'off',
  };
}

/** The app.checks values a profile's variables stand for, as `.app-config.test.yml` maps them. */
function profileChecksValues(env: Record<string, string | undefined>): Record<string, unknown> {
  return {
    relayNotifySignatures: env.SCMS_TEST_RELAY_NOTIFY_SIGNATURES ?? 'off',
    relayNotifyRunBinding: env.SCMS_TEST_RELAY_NOTIFY_RUN_BINDING ?? 'off',
  };
}

function setPath(root: Record<string, any>, dotted: string, value: unknown) {
  const keys = dotted.split('.');
  let node = root;
  for (const key of keys.slice(0, -1)) {
    if (node[key] === undefined || node[key] === null) node[key] = {};
    node = node[key];
  }
  const last = keys[keys.length - 1];
  if (value === undefined) delete node[last];
  else node[last] = value;
}

function getPath(root: Record<string, any>, dotted: string): unknown {
  return dotted.split('.').reduce<any>((node, key) => node?.[key], root);
}

/** The test process's loaded api config (the object `getConfig` caches and every caller reads). */
export async function loadedApi(): Promise<Record<string, any>> {
  return (await getConfig()).api as unknown as Record<string, any>;
}

/** The server profile running now, as the state file records it. */
export function currentProfile(): Profile | undefined {
  return readServerState()?.profile as Profile | undefined;
}

/**
 * Starts the server with `profile` (a no-op when it already runs it) and gives the test process
 * the same flags.
 */
export async function useServerProfile(profile: Profile): Promise<void> {
  await startServer(profile);
  for (const name of PROFILE_VARIABLES) delete process.env[name];
  Object.assign(process.env, COMMON_ENV, PROFILES[profile]);
  const api = await loadedApi();
  for (const [dotted, value] of Object.entries(profileApiValues(process.env))) {
    setPath(api, dotted, value);
  }
  const root = (await getConfig()) as unknown as Record<string, any>;
  for (const [dotted, value] of Object.entries(profileChecksValues(process.env))) {
    setPath(root, `app.checks.${dotted}`, value);
  }
  // Every other job type the test config lists is an extension's, read from one variable
  const extensionFormat = process.env.SCMS_TEST_EXTENSION_JOB_FORMAT ?? 'scoped';
  for (const jobType of Object.keys(api.machineTokenFormats?.jobs ?? {})) {
    if (jobType !== 'CONVERTER_TASK') api.machineTokenFormats.jobs[jobType] = extensionFormat;
  }
}

/**
 * Sets api config values on the in-process side only (dotted paths, e.g.
 * `machineTokenFormats.jobs.CONVERTER_TASK`), and returns the function that restores them.
 */
export async function overrideApi(values: Record<string, unknown>): Promise<() => Promise<void>> {
  const api = await loadedApi();
  const saved = Object.entries(values).map(
    ([dotted]) => [dotted, structuredClone(getPath(api, dotted))] as const,
  );
  for (const [dotted, value] of Object.entries(values)) setPath(api, dotted, value);
  return async () => {
    const current = await loadedApi();
    for (const [dotted, value] of saved) setPath(current, dotted, value);
  };
}

/**
 * Like `overrideApi`, for any part of the in-process config (paths from its root, e.g.
 * `app.extensions.<id>.ingest`).
 */
export async function overrideConfig(
  values: Record<string, unknown>,
): Promise<() => Promise<void>> {
  const root = (await getConfig()) as unknown as Record<string, any>;
  const saved = Object.entries(values).map(
    ([dotted]) => [dotted, structuredClone(getPath(root, dotted))] as const,
  );
  for (const [dotted, value] of Object.entries(values)) setPath(root, dotted, value);
  return async () => {
    for (const [dotted, value] of saved) setPath(root, dotted, value);
  };
}

/** Runs `fn` with `values` set on the in-process side, restoring them afterwards. */
export async function withApi<T>(values: Record<string, unknown>, fn: () => Promise<T>) {
  const restore = await overrideApi(values);
  try {
    return await fn();
  } finally {
    await restore();
  }
}
