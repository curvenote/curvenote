import { DOI_CONTENT_TYPE, SITE_DOI_CONFIG_MODE } from '@curvenote/scms-core';
import { captureServerEvent } from '@curvenote/scms-server';
import type { Context } from '@curvenote/scms-server';
import type { DoiDeps } from '../doi/types.js';
import type { RegistrationFailure } from './errors.js';

/**
 * PostHog events for the life of a DOI registration. Names and properties are
 * snake_case. Properties are ids and coarse codes only: never manuscript content, titles,
 * credentials or Crossref's raw messages.
 *
 * Every function here swallows its own errors. Analytics must never fail or slow a registration.
 */
export const DOI_EVENT = {
  /** A Register or Retry click created an attempt. */
  ATTEMPTED: 'doi_registration_attempted',
  /** Crossref confirmed the registration (success, or success with a warning). */
  SUCCEEDED: 'doi_registration_succeeded',
  /** The registration moved to FAILED. Waiting for Crossref is never a failure. */
  FAILED: 'doi_registration_failed',
  /** Register or Retry was refused before an attempt was created. */
  REFUSED: 'doi_registration_refused',
} as const;

/** The app config, as `ctx.$config`. */
export type DoiAnalyticsConfig = Context['$config'];
type Config = DoiAnalyticsConfig;
type Prisma = DoiDeps['prisma'];

function registrationType(contentType: string | null | undefined) {
  if (contentType === DOI_CONTENT_TYPE.PREPRINT) return 'preprint';
  if (contentType === DOI_CONTENT_TYPE.JOURNAL_ARTICLE) return 'journal_article';
  return undefined;
}

function accountMethod(mode: string | null | undefined) {
  if (mode === SITE_DOI_CONFIG_MODE.CURVENOTE_PREFIX) return 'curvenote_managed';
  if (mode === SITE_DOI_CONFIG_MODE.CUSTOM_PREFIX) return 'organization_managed';
  return undefined;
}

/** What every attempt event carries, read from the database so a job needs to pass only the id. */
async function loadAttempt(prisma: Prisma, depositId: string) {
  const deposit = await prisma.doiDeposit.findUnique({
    where: { id: depositId },
    select: {
      date_created: true,
      registration: {
        select: { id: true, site_id: true, content_type: true, created_by_id: true },
      },
    },
  });
  if (!deposit) return null;
  const { registration } = deposit;
  const [attemptNumber, siteConfig] = await Promise.all([
    prisma.doiDeposit.count({
      where: { registration_id: registration.id, date_created: { lte: deposit.date_created } },
    }),
    prisma.siteDoiConfig.findUnique({
      where: { site_id: registration.site_id },
      select: { mode: true },
    }),
  ]);
  return {
    userId: registration.created_by_id,
    properties: {
      registration_type: registrationType(registration.content_type),
      account_method: accountMethod(siteConfig?.mode),
      site_id: registration.site_id,
      registration_id: registration.id,
      deposit_id: depositId,
      attempt_number: attemptNumber,
    },
  };
}

type AttemptedInput = { depositId: string; userId: string };

/**
 * The attempt is committed. Runs in the user's request, so the send is left to finish after the
 * response.
 */
export async function trackDoiAttempted(prisma: Prisma, config: Config, input: AttemptedInput) {
  try {
    const attempt = await loadAttempt(prisma, input.depositId);
    if (!attempt) return;
    await captureServerEvent(
      config,
      { distinctId: input.userId, event: DOI_EVENT.ATTEMPTED, properties: attempt.properties },
      { background: true },
    );
  } catch (error) {
    console.error('[doi] could not track the attempt', input.depositId, error);
  }
}

type OutcomeInput =
  | { depositId: string; outcome: 'succeeded'; hasWarning: boolean }
  | { depositId: string; outcome: 'failed'; failureCode: string };

/**
 * A terminal outcome that has just been written, in a job or in the Register request. Awaited, so a
 * job delivers it before it returns. Attributed to who started the registration.
 */
export async function trackDoiOutcome(prisma: Prisma, config: Config, input: OutcomeInput) {
  try {
    const attempt = await loadAttempt(prisma, input.depositId);
    if (!attempt?.userId) return;
    const [event, extra] =
      input.outcome === 'succeeded'
        ? [DOI_EVENT.SUCCEEDED, { has_warning: input.hasWarning }]
        : [DOI_EVENT.FAILED, { failure_code: input.failureCode }];
    await captureServerEvent(config, {
      distinctId: attempt.userId,
      event,
      properties: { ...attempt.properties, ...extra },
    });
  } catch (error) {
    console.error('[doi] could not track the outcome', input.depositId, error);
  }
}

type RefusedInput = {
  userId: string;
  siteId: string;
  submissionId: string;
  refusal: RegistrationFailure;
};

/** The user is blocked before any attempt exists. Best-effort type and method for the context. */
export async function trackDoiRefused(prisma: Prisma, config: Config, input: RefusedInput) {
  try {
    const { siteId, submissionId, refusal } = input;
    const [submission, siteConfig] = await Promise.all([
      prisma.submission.findFirst({
        where: { id: submissionId, site_id: siteId },
        select: { kind: { select: { doi_content_type: true } } },
      }),
      prisma.siteDoiConfig.findUnique({ where: { site_id: siteId }, select: { mode: true } }),
    ]);
    const blocking = (refusal.issues ?? []).filter((issue) => issue.severity === 'blocking');
    await captureServerEvent(
      config,
      {
        distinctId: input.userId,
        event: DOI_EVENT.REFUSED,
        properties: {
          registration_type: registrationType(submission?.kind?.doi_content_type),
          account_method: accountMethod(siteConfig?.mode),
          site_id: siteId,
          refusal_reason: refusal.code,
          ...(refusal.issues ? { blocking_issue_count: blocking.length } : {}),
        },
      },
      { background: true },
    );
  } catch (error) {
    console.error('[doi] could not track the refusal', error);
  }
}
