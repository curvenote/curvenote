/**
 * Cron flows: rows in `CronJob`, the tick as Postgres' pg_cron calls it (POST /v1/cron/tick with
 * `api.cron.secret`), and the SCMS's front door.
 *
 * The tick resolves a row's `target_scope` against `api.url` (http://localhost:3031/v1 in the test
 * config) and calls it over HTTP with the bearer it minted. The front door stands where that URL
 * points: a recording proxy on port 3031 that notes each request's method, path and bearer, then
 * forwards it to the test server, so a flow sees exactly the token the tick sent and the endpoint's
 * real answer. A row with a `target_url` on the test server goes there directly.
 *
 * While a cron spec runs, the rows it did not make are disabled (and restored after), so a tick
 * runs only the flow's rows.
 */
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import {
  CronJobTargetAuth,
  CronJobTargetType,
  getLowLevelPrismaClient,
  type CronJob,
} from '@curvenote/scms-db';
import { getConfig } from '@curvenote/scms-server';
import { BASE_URL } from './server.mjs';
import { eventually } from './jobs';

const prisma = await getLowLevelPrismaClient();

export const FRONT_DOOR_PORT = 3031;

/** The tick as pg_cron's cron_tick() sends it. */
export async function tick(): Promise<Response> {
  const { api } = await getConfig();
  return fetch(`${BASE_URL}/v1/cron/tick`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${api.cron?.secret ?? ''}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
}

export type CronRowInput = {
  target_type?: CronJobTargetType;
  target_auth?: CronJobTargetAuth;
  target_scope?: string;
  target_url?: string;
  http_method?: string;
  job_type?: string;
  job_payload?: Record<string, unknown>;
};

const made: string[] = [];
let disabled: string[] = [];

/** Disables every enabled row the flow did not make (call once, in beforeAll). */
export async function isolateCronRows(): Promise<void> {
  const rows = await prisma.cronJob.findMany({ where: { enabled: true }, select: { id: true } });
  disabled = rows.map((r) => r.id);
  await prisma.cronJob.updateMany({ where: { id: { in: disabled } }, data: { enabled: false } });
}

/** Removes the flow's rows and enables the others again. */
export async function restoreCronRows(): Promise<void> {
  await prisma.cronJob.deleteMany({ where: { id: { in: made.splice(0) } } });
  await prisma.cronJob.updateMany({ where: { id: { in: disabled } }, data: { enabled: true } });
  disabled = [];
}

/** A row that is due now and then not again for a year. */
export async function addCronRow(input: CronRowInput): Promise<string> {
  const id = randomUUID();
  const now = new Date();
  made.push(id);
  await prisma.cronJob.create({
    data: {
      id,
      name: `flows-${id}`,
      schedule: '0 0 1 1 *',
      timezone: 'UTC',
      enabled: true,
      target_type: input.target_type ?? CronJobTargetType.HTTP,
      target_auth: input.target_auth ?? CronJobTargetAuth.HANDSHAKE,
      target_scope: input.target_scope,
      target_url: input.target_url,
      http_method: input.http_method ?? 'POST',
      job_type: input.job_type,
      job_payload: input.job_payload as any,
      next_run_at: new Date(now.getTime() - 60_000).toISOString(),
      date_created: now.toISOString(),
      date_modified: now.toISOString(),
    },
  });
  return id;
}

/** Waits until the tick has run the row and recorded the run. */
export async function ranRow(id: string): Promise<CronJob> {
  return eventually(
    () => prisma.cronJob.findUniqueOrThrow({ where: { id } }),
    (row) => row.last_run_at !== null && row.running_since === null,
    { what: `cron row ${id} to run` },
  );
}

export type DoorRequest = { method: string; path: string; bearer?: string; status: number };

export type FrontDoor = { requests: DoorRequest[]; close(): Promise<void> };

/** The recording proxy at api.url's host, or null when the port is taken. */
export async function openFrontDoor(): Promise<FrontDoor | null> {
  const requests: DoorRequest[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', async () => {
      const auth = req.headers.authorization;
      const entry: DoorRequest = {
        method: req.method ?? 'GET',
        path: req.url ?? '/',
        bearer: auth?.replace(/^Bearer\s+/i, ''),
        status: 0,
      };
      requests.push(entry);
      try {
        const body = chunks.length ? Buffer.concat(chunks) : undefined;
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries(req.headers)) {
          if (typeof v === 'string' && k !== 'host' && k !== 'content-length') headers[k] = v;
        }
        const upstream = await fetch(`${BASE_URL}${req.url}`, {
          method: req.method,
          headers,
          body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
        });
        entry.status = upstream.status;
        res.writeHead(upstream.status, {
          'content-type': upstream.headers.get('content-type') ?? 'text/plain',
        });
        res.end(Buffer.from(await upstream.arrayBuffer()));
      } catch {
        entry.status = 502;
        res.writeHead(502);
        res.end();
      }
    });
  });
  const opened = await new Promise<boolean>((resolve) => {
    server.once('error', () => resolve(false));
    server.listen(FRONT_DOOR_PORT, () => resolve(true));
  });
  if (!opened) return null;
  return {
    requests,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
