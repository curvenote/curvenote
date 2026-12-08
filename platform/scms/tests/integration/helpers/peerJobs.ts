/* eslint-disable import/no-extraneous-dependencies */
import { vi } from 'vitest';
import { uuidv7 } from 'uuidv7';
import type { Workflow, WorkflowTransition } from '@curvenote/scms-core';
import {
  Context,
  coreHandlers,
  dbCreateUserWithPrimaryLinkedAccount,
  ensureJobRow,
  getAppExtensions,
  getConfig,
  getPrismaClient,
} from '@curvenote/scms-server';
import { createMockAuthenticator, createMockRequest, createMockSessionStorage } from './mocks';

export function transition(
  name: string,
  [from, to]: [string | null, string],
  message?: string,
): WorkflowTransition {
  return {
    version: 1,
    name,
    sourceStateName: from,
    targetStateName: to,
    labels: {},
    userTriggered: false,
    help: '',
    requiredScopes: [],
    requiresJob: false,
    ...(message ? { options: { message } } : {}),
  };
}

export function workflowOf(
  name: string,
  initialState: string,
  transitions: WorkflowTransition[],
): Workflow {
  return { version: 1, name, label: name, states: {}, initialState, transitions };
}

export async function ensureServiceAccount() {
  const config = await getConfig();
  const id = config.api.submissionsServiceAccount.id;
  const prisma = await getPrismaClient();
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) {
    await dbCreateUserWithPrimaryLinkedAccount({
      id,
      email: `service-${id}@example.com`,
      username: `service-${id}`,
      primaryProvider: 'local',
      displayName: 'Service account',
      profile: { id },
    });
  }
  return id;
}

export async function jobContext(api: Record<string, unknown> = {}) {
  const config = await getConfig();
  const registered = Object.fromEntries(getAppExtensions().map(({ id }) => [id, {}]));
  const extensions = { ...registered, ...config.app.extensions };
  const withApi = {
    ...config,
    app: { ...config.app, extensions },
    api: { ...config.api, ...api },
  };
  return new Context(
    withApi as any,
    createMockAuthenticator(),
    createMockSessionStorage(),
    createMockRequest(),
  );
}

export async function queuedJob(job_type: string, payload: Record<string, unknown>) {
  const job_id = uuidv7();
  await ensureJobRow({ job_id, job_type, payload }, 'QUEUED');
  return job_id;
}

export async function jobsFor(job_type: string, submissionVersionId?: string) {
  const prisma = await getPrismaClient();
  return prisma.job.findMany({
    where: {
      job_type,
      ...(submissionVersionId
        ? { payload: { path: ['submission_version_id'], equals: submissionVersionId } }
        : {}),
    },
    orderBy: { date_created: 'asc' },
  });
}

export async function statusOf(submissionVersionId: string) {
  const prisma = await getPrismaClient();
  const version = await prisma.submissionVersion.findUniqueOrThrow({
    where: { id: submissionVersionId },
    select: { status: true, transition: true },
  });
  return version;
}

export async function lastStatusChange(submissionVersionId: string) {
  const prisma = await getPrismaClient();
  return prisma.activity.findFirst({
    where: {
      submission_version_id: submissionVersionId,
      activity_type: 'SUBMISSION_VERSION_STATUS_CHANGE',
    },
    orderBy: { date_created: 'desc' },
  });
}

type Answer = Response | 'no-answer';

export function fakeTransport(answers: Answer[]) {
  const bodies: string[] = [];
  const urls: string[] = [];
  const fake = vi.fn(async (request: Request) => {
    urls.push(request.url);
    const body = await request.clone().text();
    bodies.push(body);
    const next = answers.shift() ?? 'no-answer';
    if (next === 'no-answer') {
      throw new TypeError('fetch failed');
    }
    return next;
  });
  vi.stubGlobal('fetch', fake);
  return { bodies, urls };
}

export function answer(status: number, body: Record<string, unknown> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export async function runFailedDefault(failedJobId: string, failedJobType: string) {
  const prisma = await getPrismaClient();
  await prisma.job.update({ where: { id: failedJobId }, data: { status: 'FAILED' } });
  const payload = {
    failed_job_id: failedJobId,
    failed_job_type: failedJobType,
    reason: 'handler_failed',
    source: 'test',
  };
  const id = await queuedJob('JOB_FAILED_DEFAULT', payload);
  const job = { id, job_type: 'JOB_FAILED_DEFAULT', payload };
  const context = await jobContext();
  await coreHandlers.JOB_FAILED_DEFAULT(context, job);
  await prisma.job.delete({ where: { id } });
}

type InsertFailure = { bId: string; times: number; code: string };

export async function failMessageInserts({ bId, times, code }: InsertFailure) {
  const prisma = await getPrismaClient();
  const name = `test_fail_${bId.replace(/-/g, '_')}`;
  await prisma.$executeRawUnsafe(`CREATE SEQUENCE ${name}`);
  await prisma.$executeRawUnsafe(
    `CREATE FUNCTION ${name}() RETURNS trigger AS $$ BEGIN
       IF NEW.b_id = '${bId}' AND nextval('${name}') <= ${times} THEN
         RAISE EXCEPTION 'test insert failure' USING ERRCODE = '${code}';
       END IF;
       RETURN NEW;
     END $$ LANGUAGE plpgsql`,
  );
  await prisma.$executeRawUnsafe(
    `CREATE TRIGGER ${name} BEFORE INSERT ON "PeerMessage" FOR EACH ROW EXECUTE FUNCTION ${name}()`,
  );
  return async () => {
    await prisma.$executeRawUnsafe(`DROP TRIGGER ${name} ON "PeerMessage"`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION ${name}()`);
    await prisma.$executeRawUnsafe(`DROP SEQUENCE ${name}`);
  };
}
