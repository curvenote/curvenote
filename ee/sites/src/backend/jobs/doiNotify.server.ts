import { siteSubmissionAppPath } from '@curvenote/scms-core';
import type { Context, CreateJob } from '@curvenote/scms-core';
import type { Prisma } from '@curvenote/scms-db';
import { getPrismaClient } from '@curvenote/scms-server';
import type { DoiDeps } from '../doi/types.js';
import { doiNotification } from '../registration/notification.js';
import type { DoiNotification } from '../registration/notification.js';
import { errorName } from './doiServiceAdd.server.js';
import { complete, fail, parsePayload } from './handler.server.js';

const attemptSelect = {
  id: true,
  status: true,
  error: true,
  warning: true,
  date_created: true,
  created_by: { select: { email: true } },
  submission_version: { select: { work_version: { select: { title: true } } } },
  registration: {
    select: {
      doi: true,
      registered_at: true,
      submission_id: true,
      site: { select: { name: true, title: true } },
    },
  },
} satisfies Prisma.DoiDepositSelect;

type NotifiedAttempt = Prisma.DoiDepositGetPayload<{ select: typeof attemptSelect }>;

function appUrl(ctx: Context, path: string) {
  const origin = ctx.$config.app.adminUrl.replace(/\/$/, '');
  return `${origin}${path}`;
}

function notificationFor(ctx: Context, attempt: NotifiedAttempt): DoiNotification | null {
  const { registration } = attempt;
  const { site } = registration;
  return doiNotification(
    {
      status: attempt.status,
      error: attempt.error,
      warning: attempt.warning,
      doi: registration.doi,
      startedAt: attempt.date_created,
      registeredAt: registration.registered_at,
    },
    {
      submissionTitle: attempt.submission_version.work_version.title,
      siteTitle: site.title,
      submissionUrl: appUrl(ctx, siteSubmissionAppPath(site.name, registration.submission_id)),
      doiSettingsUrl: appUrl(ctx, `/app/sites/${site.name}/doi`),
    },
  );
}

async function claim(prisma: DoiDeps['prisma'], depositId: string) {
  const notifiedAt = new Date().toISOString();
  const { count } = await prisma.doiDeposit.updateMany({
    where: { id: depositId, notified_at: null },
    data: { notified_at: notifiedAt },
  });
  if (count === 0) {
    return null;
  }
  return notifiedAt;
}

type Claim = { depositId: string; notifiedAt: string };

async function release(prisma: DoiDeps['prisma'], { depositId, notifiedAt }: Claim) {
  await prisma.doiDeposit.updateMany({
    where: { id: depositId, notified_at: notifiedAt },
    data: { notified_at: null },
  });
}

type Delivery = { to: string; notification: DoiNotification };

async function send(ctx: Context, { to, notification }: Delivery) {
  const { doiEmailTemplates } = await import('../emails/templates.js');
  const templates = doiEmailTemplates();
  await ctx.sendEmail({ ...notification, to }, templates);
}

export async function doiNotifyHandler(ctx: Context, data: CreateJob) {
  const { depositId } = parsePayload(data.payload);
  const prisma = await getPrismaClient();
  const attempt = await prisma.doiDeposit.findUnique({
    where: { id: depositId },
    select: attemptSelect,
  });
  if (!attempt) {
    return fail(data.id, `Deposit ${depositId} not found`);
  }
  const notification = notificationFor(ctx, attempt);
  if (!notification) {
    return complete(data.id, `deposit ${depositId}: no email for a ${attempt.status} attempt`);
  }
  const to = attempt.created_by?.email;
  if (!to) {
    return complete(data.id, `deposit ${depositId}: no recipient, not sent`);
  }
  const notifiedAt = await claim(prisma, depositId);
  if (!notifiedAt) {
    return complete(data.id, `deposit ${depositId}: already notified`);
  }
  try {
    await send(ctx, { to, notification });
  } catch (error) {
    await release(prisma, { depositId, notifiedAt });
    return fail(
      data.id,
      `deposit ${depositId}: ${notification.eventType} not sent: ${errorName(error)}`,
    );
  }
  return complete(data.id, `deposit ${depositId}: ${notification.eventType} handed to email`);
}
