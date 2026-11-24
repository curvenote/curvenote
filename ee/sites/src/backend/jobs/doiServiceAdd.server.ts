import { DOI_REGISTRATION_STATUS } from '@curvenote/scms-core';
import type { Context, CreateJob } from '@curvenote/scms-core';
import { SlackEventType, createArticleUrl, getPrismaClient } from '@curvenote/scms-server';
import type { DoiDeps } from '../doi/types.js';
import { addDoiRecord } from '../doiService/client.server.js';
import { doiServiceFromConfig } from '../doiService/config.server.js';
import { scheduledAtAfter } from './backoff.js';
import { complete, completeRescheduled, fail, parsePayload } from './handler.server.js';
import type { DoiJobPayload } from './handler.server.js';
import { insertJobRow } from './schedule.server.js';
import { DoiJobTypes } from './names.js';

type Target = { doi: string; status: string; url?: string };

async function loadTarget(prisma: DoiDeps['prisma'], depositId: string): Promise<Target | null> {
  const row = await prisma.doiDeposit.findUnique({
    where: { id: depositId },
    select: {
      registration: { select: { doi: true, status: true } },
      submission_version: {
        select: {
          work_version: { select: { work_id: true } },
          submission: {
            select: {
              site: { select: { domains: { select: { default: true, hostname: true } } } },
            },
          },
        },
      },
    },
  });
  if (!row) {
    return null;
  }
  const { work_version, submission } = row.submission_version;
  return { ...row.registration, url: createArticleUrl(submission.site, work_version.work_id) };
}

type Outcome =
  | { kind: 'resolves'; url: string }
  | { kind: 'retry'; reason: string }
  | { kind: 'stuck'; reason: string };

const NOT_ADDED = 'was not added to the DOI service and will not be retried';

async function addToService(ctx: Context, { doi, url }: Target): Promise<Outcome> {
  if (!url) {
    return { kind: 'stuck', reason: `${NOT_ADDED}: the Site has no domain to point it at` };
  }
  let service;
  try {
    service = doiServiceFromConfig(ctx.$config);
  } catch (error) {
    return { kind: 'retry', reason: error instanceof Error ? error.message : String(error) };
  }
  const answer = await addDoiRecord(service, { doi, url });
  if (answer.state === 'retry') {
    return { kind: 'retry', reason: answer.reason };
  }
  if (answer.state === 'rejected') {
    return { kind: 'stuck', reason: `${NOT_ADDED}: ${answer.reason}` };
  }
  if (answer.state === 'exists' && answer.url !== url) {
    return {
      kind: 'stuck',
      reason: `points at ${answer.url} at the DOI service, not ${url}; it was not changed and will not be retried`,
    };
  }
  return { kind: 'resolves', url };
}

const ALERT_AT_ATTEMPT = 6;

type Alert = { metadata: Record<string, unknown>; message: string };

function alertNotAdded(ctx: Context, { metadata, message }: Alert) {
  return ctx.sendSlackNotification({
    eventType: SlackEventType.DOI_SERVICE_NOT_ADDED,
    color: 'danger',
    message,
    metadata,
  });
}

/** The error's name only: a database error's message can carry query arguments. */
export function errorName(error: unknown) {
  return error instanceof Error ? error.name : 'unknown error';
}

type RetryInput = {
  ctx: Context;
  jobId: string;
  payload: DoiJobPayload;
  subject: string;
  metadata: Record<string, unknown>;
  reason: string;
};

async function retry({ ctx, jobId, payload, subject, metadata, reason }: RetryInput) {
  const next = payload.attempt + 1;
  let scheduledAt: string;
  try {
    scheduledAt = scheduledAtAfter(new Date(), payload.attempt);
    await insertJobRow(await getPrismaClient(), {
      jobType: DoiJobTypes.DOI_SERVICE_ADD,
      payload: { ...payload, attempt: next },
      scheduledAt,
    });
  } catch (error) {
    return alertNotAdded(ctx, {
      metadata,
      message: `${subject} could not be added to the DOI service: ${errorName(error)} scheduling attempt ${next}; no further attempt is scheduled, add it to the DOI service by hand`,
    });
  }
  try {
    return await completeRescheduled(jobId, { subject, reason, scheduledAt });
  } finally {
    if (payload.attempt === ALERT_AT_ATTEMPT) {
      await alertNotAdded(ctx, {
        metadata,
        message: `${subject} could not be added to the DOI service in ${ALERT_AT_ATTEMPT} attempts: ${reason}; still retrying`,
      });
    }
  }
}

type SettleInput = {
  ctx: Context;
  jobId: string;
  payload: DoiJobPayload;
  target: Target;
  outcome: Outcome;
};

async function settle({ ctx, jobId, payload, target, outcome }: SettleInput) {
  const { doi, url } = target;
  const metadata = { doi, siteId: payload.siteId, attempt: payload.attempt, ...(url && { url }) };
  switch (outcome.kind) {
    case 'resolves':
      try {
        return await complete(jobId, `${doi}: on the DOI service, pointing at ${outcome.url}`);
      } finally {
        if (payload.attempt > ALERT_AT_ATTEMPT) {
          await ctx.sendSlackNotification({
            eventType: SlackEventType.DOI_SERVICE_ADDED,
            color: 'good',
            message: `${doi} is on the DOI service now, pointing at ${outcome.url}`,
            metadata,
          });
        }
      }
    case 'retry':
      return retry({ ctx, jobId, payload, subject: doi, metadata, reason: outcome.reason });
    case 'stuck': {
      const message = `${doi} ${outcome.reason}`;
      try {
        return await fail(jobId, message);
      } finally {
        await alertNotAdded(ctx, { metadata, message });
      }
    }
  }
}

type Attempt =
  | { kind: 'deposit_gone' }
  | { kind: 'not_registered'; target: Target }
  | { kind: 'answered'; target: Target; outcome: Outcome };

async function attemptAdd(ctx: Context, depositId: string): Promise<Attempt> {
  const target = await loadTarget(await getPrismaClient(), depositId);
  if (!target) {
    return { kind: 'deposit_gone' };
  }
  if (target.status !== DOI_REGISTRATION_STATUS.REGISTERED) {
    return { kind: 'not_registered', target };
  }
  return { kind: 'answered', target, outcome: await addToService(ctx, target) };
}

async function runAttempt(ctx: Context, jobId: string, payload: DoiJobPayload) {
  let attempt: Attempt;
  try {
    attempt = await attemptAdd(ctx, payload.depositId);
  } catch (error) {
    return retry({
      ctx,
      jobId,
      payload,
      subject: `The DOI of deposit ${payload.depositId}`,
      metadata: { depositId: payload.depositId, siteId: payload.siteId, attempt: payload.attempt },
      reason: errorName(error),
    });
  }
  switch (attempt.kind) {
    case 'deposit_gone':
      return fail(jobId, `Deposit ${payload.depositId} not found`);
    case 'not_registered':
      return complete(jobId, `no-op: ${attempt.target.doi} is ${attempt.target.status}`);
    case 'answered':
      return settle({ ctx, jobId, payload, target: attempt.target, outcome: attempt.outcome });
  }
}

/**
 * No retry horizon, unlike the Crossref jobs: the DOI is already registered at Crossref.
 * Never throws: what escapes `runAttempt` is a failed write to this job's own row, after the next
 * attempt and any alert are settled, and a runner redelivery would start a second chain.
 */
export async function doiServiceAddHandler(ctx: Context, data: CreateJob) {
  const payload = parsePayload(data.payload);
  try {
    return await runAttempt(ctx, data.id, payload);
  } catch (error) {
    console.error('[doi-job]', data.id, `deposit ${payload.depositId}: ${errorName(error)}`);
  }
}
