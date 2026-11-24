/**
 * The cron flow (flow 3), run on two server profiles: `mixed` (`cron: legacy`, the default: the
 * tick mints a legacy endpoint-scoped handshake) and `new` (`cron: scoped`: a cron token, only for
 * a registered endpoint). The same stories, with each profile's expected answers, so the two
 * formats are seen side by side and going back to the default is seen to give the legacy path.
 *
 * Real: the tick route and `runDueCronJobs` on the test server, the registered endpoints (POST
 * /v1/loopback, POST /v1/jobs/promote-scheduled), the queue for the promoted job. Stood in for:
 * pg_cron (the test calls the tick as cron_tick() does) and the SCMS's public URL (the front door,
 * a recording proxy, tests/flows/harness/cron.ts).
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  CronJobTargetAuth,
  CronJobTargetType,
  JobStatus,
  Prisma,
  getLowLevelPrismaClient,
} from '@curvenote/scms-db';
import {
  createScopedHandshakeToken,
  enqueueAndDispatchJob,
  getConfig,
  loadMachineTokenKeys,
  mintCronToken,
} from '@curvenote/scms-server';
import {
  addCronRow,
  isolateCronRows,
  openFrontDoor,
  ranRow,
  restoreCronRows,
  tick,
  type FrontDoor,
} from './cron';
import { decodeJwt, jobRow } from './jobs';
import { captureLogs, expectNoTokenInLogs, logMark } from './logs';
import { useServerProfile } from './profile';
import { QUEUE_AVAILABLE, pauseServerDrain, queuedMessages } from './queue';
import { BASE_URL } from './server.mjs';
import { api } from './users';

const LOOPBACK = 'POST:/v1/loopback';
const PROMOTE = 'POST:/v1/jobs/promote-scheduled';
const UNREGISTERED = 'POST:/v1/flows/not-a-cron-endpoint';

/** The ids of every job of a type (rows other flows made can be dated ahead: their clock moved). */
async function jobIdsOfType(jobType: string): Promise<string[]> {
  const prisma = await getLowLevelPrismaClient();
  const rows = await prisma.job.findMany({ where: { job_type: jobType }, select: { id: true } });
  return rows.map((r) => r.id);
}

export function cronFlow(profile: 'mixed' | 'new') {
  const scoped = profile === 'new';
  let door: FrontDoor | null;
  const tokens: string[] = [];

  beforeAll(async () => {
    await useServerProfile(profile);
    captureLogs();
    await pauseServerDrain();
    await isolateCronRows();
    door = await openFrontDoor();
  });

  afterAll(async () => {
    await door?.close();
    await restoreCronRows();
  });

  /** What the front door saw for a path since `from`. */
  const seenAt = (path: string, from: number) =>
    (door?.requests.slice(from) ?? []).filter((r) => r.path === path);

  describe(`cron (${scoped ? 'scoped' : 'legacy'}): a real tick calls a registered endpoint`, () => {
    test('the tick mints a bearer for the row and calls the endpoint over HTTP; the endpoint answers and the run is recorded', async () => {
      const mark = logMark();
      const id = await addCronRow({
        target_scope: LOOPBACK,
        target_url: `${BASE_URL}/v1/loopback`,
      });
      expect((await tick()).status).toBe(202);
      const row = await ranRow(id);
      expect(row.last_status, row.last_error ?? '').toBe('SUCCESS');
      expectNoTokenInLogs(tokens, mark);
    });

    test.runIf(QUEUE_AVAILABLE)(
      "promote-scheduled: the endpoint's effect is visible, a scheduled job whose time has come is queued",
      async () => {
        const prisma = await getLowLevelPrismaClient();
        const jobId = randomUUID();
        await enqueueAndDispatchJob({
          job_id: jobId,
          job_type: 'LOOPBACK',
          payload: {},
          scheduled_at: new Date(Date.now() + 3_600_000).toISOString(),
        });
        expect((await jobRow(jobId)).status).toBe(JobStatus.SCHEDULED);
        await prisma.job.update({
          where: { id: jobId },
          data: { scheduled_at: new Date(Date.now() - 60_000).toISOString() },
        });
        const id = await addCronRow({
          target_scope: PROMOTE,
          target_url: `${BASE_URL}/v1/jobs/promote-scheduled`,
        });
        expect((await tick()).status).toBe(202);
        const row = await ranRow(id);
        expect(row.last_status, row.last_error ?? '').toBe('SUCCESS');
        expect((await jobRow(jobId)).status).toBe(JobStatus.QUEUED);
        const queued = await queuedMessages(jobId);
        expect(queued).toHaveLength(1);
        // The promoted job is not run here: its message is removed and the job cancelled
        await prisma.$queryRaw(Prisma.sql`SELECT pgmq.delete('job', ${queued[0].msg_id}::bigint)`);
        await prisma.job.update({ where: { id: jobId }, data: { status: JobStatus.CANCELLED } });
      },
    );
  });

  describe(`cron (${scoped ? 'scoped' : 'legacy'}): the bearer the tick sends, seen at the front door`, () => {
    test(`a row naming only its scope goes to api.url with ${scoped ? 'a cron token for that one endpoint' : 'a legacy endpoint handshake'}`, async (ctx) => {
      if (!door) ctx.skip();
      const from = door!.requests.length;
      const id = await addCronRow({ target_scope: LOOPBACK });
      expect((await tick()).status).toBe(202);
      const row = await ranRow(id);
      expect(row.last_status, row.last_error ?? '').toBe('SUCCESS');
      const [request] = seenAt('/v1/loopback', from);
      expect(request?.status).toBe(200);
      tokens.push(request.bearer!);
      const { header, claims } = decodeJwt(request.bearer!);
      if (scoped) {
        expect(header).toMatchObject({ typ: 'scms-cron+jwt', alg: 'EdDSA' });
        expect(claims.authorization_details).toEqual([
          expect.objectContaining({ type: 'endpoint', method: 'POST', path: '/v1/loopback' }),
        ]);
      } else {
        expect(header.alg).toBe('HS256');
        expect(claims.endpoint_scope).toBe(LOOPBACK);
      }
    });

    test('the captured token replayed on another endpoint, on a job route and on a user route: refused (401)', async (ctx) => {
      if (!door || tokens.length === 0) ctx.skip();
      const token = tokens[tokens.length - 1];
      const promote = await fetch(`${BASE_URL}/v1/jobs/promote-scheduled`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(promote.status).toBe(401);
      const drain = await fetch(`${BASE_URL}/v1/jobs/push-to-drain`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(drain.status).toBe(401);
      const job = await api(`jobs/${randomUUID()}`, {
        method: 'PATCH',
        token,
        body: { status: 'RUNNING' },
      });
      expect([401, 403]).toContain(job.status);
      const mine = await api('my/user', { token });
      expect(mine.status).toBe(401);
    });

    test('the captured token replayed on its own endpoint, within its lifetime, is accepted (no replay store: it lives 15 minutes)', async (ctx) => {
      if (!door || tokens.length === 0) ctx.skip();
      const again = await fetch(`${BASE_URL}/v1/loopback`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokens[tokens.length - 1]}` },
      });
      expect(again.status).toBe(200);
    });

    test(
      scoped
        ? 'a row for an unregistered endpoint is refused at the tick: no token is minted and nothing is called'
        : 'legacy: a row for an unregistered endpoint still gets an endpoint handshake for that scope (what cron: scoped closes)',
      async (ctx) => {
        if (!door) ctx.skip();
        const from = door!.requests.length;
        const id = await addCronRow({ target_scope: UNREGISTERED });
        expect((await tick()).status).toBe(202);
        const row = await ranRow(id);
        expect(row.last_status).toBe('FAILED');
        const seen = seenAt('/v1/flows/not-a-cron-endpoint', from);
        if (scoped) {
          expect(row.last_error).toBe(`Cron endpoint ${UNREGISTERED} is not registered`);
          expect(seen).toHaveLength(0);
        } else {
          expect(seen).toHaveLength(1);
          expect(decodeJwt(seen[0].bearer!).claims.endpoint_scope).toBe(UNREGISTERED);
          tokens.push(seen[0].bearer!);
        }
      },
    );
  });

  describe(`cron (${scoped ? 'scoped' : 'legacy'}): both formats side by side`, () => {
    test('a cron token (from a scheduler on cron: scoped) is accepted by the endpoint whatever this server mints', async () => {
      const keys = (await loadMachineTokenKeys(await getConfig()))!;
      const { token } = await mintCronToken({ method: 'POST', path: '/v1/loopback' }, keys);
      const res = await fetch(`${BASE_URL}/v1/loopback`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(res.status).toBe(200);
    });

    test('a legacy endpoint handshake (from a scheduler still on legacy) is accepted too', async () => {
      const { api: apiConfig } = await getConfig();
      const legacy = createScopedHandshakeToken(
        LOOPBACK,
        apiConfig.handshakeIssuer,
        apiConfig.handshakeSigningSecret,
        Math.floor(Date.now() / 1000) + 900,
      );
      const res = await fetch(`${BASE_URL}/v1/loopback`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${legacy}` },
      });
      expect(res.status).toBe(200);
    });

    test(
      scoped
        ? 'a JOB row that needs a person (PUBLISH) is refused at the tick and starts nothing'
        : 'legacy: a JOB row for PUBLISH is started as the service account (what cron: scoped refuses)',
      async () => {
        const before = await jobIdsOfType('PUBLISH');
        const id = await addCronRow({
          target_type: CronJobTargetType.JOB,
          target_auth: CronJobTargetAuth.NONE,
          job_type: 'PUBLISH',
          job_payload: {},
        });
        expect((await tick()).status).toBe(202);
        const row = await ranRow(id);
        const started = (await jobIdsOfType('PUBLISH')).filter((j) => !before.includes(j));
        if (scoped) {
          expect(row.last_status).toBe('FAILED');
          expect(row.last_error).toMatch(/cannot start PUBLISH under cron: scoped/);
          expect(started).toHaveLength(0);
        } else {
          // The enqueue-time scope check refuses a PUBLISH with no submission version, or the
          // row reaches the queue: either way nothing checks for a person at the tick
          expect(row.last_error ?? '').not.toMatch(/cron: scoped/);
        }
      },
    );

    test.runIf(QUEUE_AVAILABLE)(
      'the stale-job-reaper JOB row (REAP_STALE_JOBS, no person needed) is enqueued by the tick',
      async () => {
        const before = await jobIdsOfType('REAP_STALE_JOBS');
        const id = await addCronRow({
          target_type: CronJobTargetType.JOB,
          target_auth: CronJobTargetAuth.NONE,
          job_type: 'REAP_STALE_JOBS',
          job_payload: {},
        });
        expect((await tick()).status).toBe(202);
        const row = await ranRow(id);
        expect(row.last_status, row.last_error ?? '').toBe('SUCCESS');
        const prisma = await getLowLevelPrismaClient();
        const added = (await jobIdsOfType('REAP_STALE_JOBS')).filter((j) => !before.includes(j));
        expect(added).toHaveLength(1);
        const jobs = await prisma.job.findMany({ where: { id: { in: added } } });
        expect(jobs[0].status).toBe(JobStatus.QUEUED);
        const queued = await queuedMessages(jobs[0].id);
        expect(queued).toHaveLength(1);
        expect(Object.keys(queued[0].message)).toContain(scoped ? 'stamp' : 'handshake');
      },
    );

    test('no bearer the tick sent reached a log line', async () => {
      expectNoTokenInLogs(tokens);
    });
  });
}
