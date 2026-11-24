/**
 * The handshake flows suite's test server (tests/flows): one server on port 3032, started with
 * one of three server profiles, and restarted only when a spec asks for another profile. Plain
 * JavaScript so the global setup (vitest.setup.flows.mjs) and the specs share it.
 *
 * A profile is a set of SCMS_TEST_* variables that `.app-config.test.yml` reads, each falling back
 * to the value every other suite runs with. The suite starts the server at most three times:
 *
 * | Profile  | queue  | cron   | inProcess | CONVERTER_TASK            | extension jobs | reaper | notify  |
 * | -------- | ------ | ------ | --------- | ------------------------- | -------------- | ------ | ------- |
 * | `mixed`  | legacy | legacy | legacy    | scoped, dispatch both     | scoped         | off    | off     |
 * | `legacy` | legacy | legacy | legacy    | legacy, dispatch bearer   | legacy         | off    | log     |
 * | `new`    | stamp  | scoped | recheck   | scoped, dispatch exchange | scoped         | on     | enforce |
 *
 * "Extension jobs" are the extension job types the test config lists under
 * `api.machineTokenFormats.jobs` (SCMS_TEST_EXTENSION_JOB_FORMAT). "Notify" is the mode of the
 * three checks a check run's notify hook makes, each set from its own variable:
 * `api.notifyCapabilities` (the capability in the URL), `app.checks.relayNotifySignatures` (the
 * relay's signature) and `app.checks.relayNotifyRunBinding` (the signed webhook-id names the run).
 * The webhook flows run once on each profile, so each check is seen off, logging and enforced.
 *
 * `mixed` is the test config as every other suite reads it (no variable set): the old and the new
 * formats side by side. Every profile also points `api.tasksCallbackUrl` at this server, so the
 * job URL a worker is given reaches it.
 *
 * The server runs detached, its output appended to the server log (SCMS_FLOWS_SERVER_LOG, default
 * `$RESULTS_DIR/flows-server.log` in CI or the system temp dir), which the specs read to check that
 * no token reached a log line. Its pid and profile are kept in a state file beside the log.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FLOWS_PORT = 3032;
export const BASE_URL = `http://localhost:${FLOWS_PORT}`;

const SCMS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** Set for every profile: the job URL a worker is given points at this server. */
export const COMMON_ENV = {
  SCMS_TEST_TASKS_CALLBACK_URL: `${BASE_URL}/v1`,
};

/** Every variable a profile may set; one a profile does not name is unset (its fallback). */
export const PROFILE_VARIABLES = [
  'SCMS_TEST_QUEUE_FORMAT',
  'SCMS_TEST_CRON_FORMAT',
  'SCMS_TEST_IN_PROCESS_FORMAT',
  'SCMS_TEST_CONVERTER_TASK_FORMAT',
  'SCMS_TEST_EXTENSION_JOB_FORMAT',
  'SCMS_TEST_CONVERTER_TASK_DISPATCH',
  'SCMS_TEST_JOB_REAPER',
  'SCMS_TEST_NOTIFY_CAPABILITIES',
  'SCMS_TEST_RELAY_NOTIFY_SIGNATURES',
  'SCMS_TEST_RELAY_NOTIFY_RUN_BINDING',
];

/** @type {Record<'mixed' | 'legacy' | 'new', Record<string, string>>} */
export const PROFILES = {
  mixed: {},
  legacy: {
    SCMS_TEST_CONVERTER_TASK_FORMAT: 'legacy',
    SCMS_TEST_EXTENSION_JOB_FORMAT: 'legacy',
    SCMS_TEST_CONVERTER_TASK_DISPATCH: 'bearer',
    SCMS_TEST_NOTIFY_CAPABILITIES: 'log',
    SCMS_TEST_RELAY_NOTIFY_SIGNATURES: 'log',
    SCMS_TEST_RELAY_NOTIFY_RUN_BINDING: 'log',
  },
  new: {
    SCMS_TEST_QUEUE_FORMAT: 'stamp',
    SCMS_TEST_CRON_FORMAT: 'scoped',
    SCMS_TEST_IN_PROCESS_FORMAT: 'recheck',
    SCMS_TEST_CONVERTER_TASK_FORMAT: 'scoped',
    SCMS_TEST_EXTENSION_JOB_FORMAT: 'scoped',
    SCMS_TEST_CONVERTER_TASK_DISPATCH: 'exchange',
    SCMS_TEST_JOB_REAPER: 'on',
    SCMS_TEST_NOTIFY_CAPABILITIES: 'enforce',
    SCMS_TEST_RELAY_NOTIFY_SIGNATURES: 'enforce',
    SCMS_TEST_RELAY_NOTIFY_RUN_BINDING: 'enforce',
  },
};

/** The order the sequencer runs the profiles in: each is started once. */
export const PROFILE_ORDER = ['mixed', 'legacy', 'new'];

export function serverLogPath() {
  if (process.env.SCMS_FLOWS_SERVER_LOG) return process.env.SCMS_FLOWS_SERVER_LOG;
  const dir = process.env.RESULTS_DIR || os.tmpdir();
  return path.join(dir, 'flows-server.log');
}

function statePath() {
  return `${serverLogPath()}.state.json`;
}

/** The environment for a profile: the current one with the profile's variables set or unset. */
export function profileEnv(profile, base = process.env) {
  const env = { ...base, ...COMMON_ENV };
  for (const name of PROFILE_VARIABLES) delete env[name];
  return { ...env, ...PROFILES[profile] };
}

/** @returns {{ pid: number, profile: string } | null} */
export function readServerState() {
  try {
    return JSON.parse(fs.readFileSync(statePath(), 'utf8'));
  } catch {
    return null;
  }
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function answers() {
  try {
    const res = await fetch(BASE_URL, { signal: AbortSignal.timeout(5000) });
    return res.status === 200;
  } catch {
    return false;
  }
}

async function portIsFree() {
  try {
    await fetch(BASE_URL, { signal: AbortSignal.timeout(2000) });
    return false;
  } catch {
    return true;
  }
}

/** Stops the server the state file names (its process group), and waits for the port to free. */
export async function stopServer() {
  const state = readServerState();
  if (state?.pid) {
    for (const signal of ['SIGTERM', 'SIGKILL']) {
      try {
        process.kill(-state.pid, signal);
      } catch {
        // already gone
      }
      const deadline = Date.now() + 15_000;
      while (Date.now() < deadline && !(await portIsFree())) await delay(250);
      if (await portIsFree()) break;
    }
  }
  fs.rmSync(statePath(), { force: true });
}

/**
 * Starts the server with `profile` (stopping one with another profile first) and waits until it
 * answers. Refuses to start over a server on the port that this suite did not start.
 */
export async function startServer(profile) {
  if (!PROFILES[profile]) throw new Error(`Unknown flows server profile ${profile}`);
  const state = readServerState();
  if (state?.profile === profile && (await answers())) return;
  await stopServer();
  if (!(await portIsFree())) {
    throw new Error(`Port ${FLOWS_PORT} is in use by a server the flows suite did not start`);
  }
  const log = serverLogPath();
  fs.mkdirSync(path.dirname(log), { recursive: true });
  fs.appendFileSync(log, `\n===== flows server: profile ${profile} =====\n`);
  const out = fs.openSync(log, 'a');
  const child = spawn('bun', ['run', 'test:start-server'], {
    cwd: SCMS_DIR,
    env: profileEnv(profile),
    detached: true,
    stdio: ['ignore', out, out],
  });
  child.unref();
  fs.closeSync(out);
  fs.writeFileSync(statePath(), JSON.stringify({ pid: child.pid, profile }));
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`The flows server (${profile}) exited with ${child.exitCode}; see ${log}`);
    }
    if (await answers()) {
      console.log(`[flows] server ready with profile ${profile}`);
      return;
    }
    await delay(1000);
  }
  throw new Error(`The flows server (${profile}) did not answer within 240 s; see ${log}`);
}
