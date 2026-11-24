import type { Detail } from '@curvenote/email';
import { DOI_DEPOSIT_STATUS } from '@curvenote/scms-core';
import { buildUrl } from 'doi-utils';
import { DOI_REGISTERED_EMAIL, DOI_REGISTRATION_FAILED_EMAIL } from '../emails/types.js';
import type { DoiEmailProps, EmailPart } from '../emails/types.js';
import { describeFailureEmail } from './failureEmail.js';
import type { FailureEmail } from './failureEmail.js';

type SettledAttempt = {
  status: string;
  error: string | null;
  warning: string | null;
  doi: string;
  startedAt: string;
  registeredAt: string | null;
};

type NotificationTarget = {
  submissionTitle: string;
  siteTitle: string;
  submissionUrl: string;
  doiSettingsUrl: string;
};

export type DoiNotification = {
  eventType: string;
  subject: string;
  ignoreUnsubscribe: boolean;
  templateProps: DoiEmailProps;
};

const STARTED_IT = 'You’re getting this because you started this DOI registration.';
const SENT_ANYWAY = 'We send it even if you’ve turned off emails, because it needs you.';
const WARNING =
  'Crossref registered it with a note about the metadata. The DOI works; you may want to check the submission’s details.';

const DAY = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const TIME = new Intl.DateTimeFormat('en-US', { timeStyle: 'short', timeZone: 'UTC' });

function day(iso: string) {
  return DAY.format(new Date(iso));
}

function dayAndTime(iso: string) {
  const date = new Date(iso);
  return `${DAY.format(date)}, ${TIME.format(date)} UTC`;
}

function doiDetail(doi: string, registered: boolean): Detail {
  const url = buildUrl(doi);
  if (registered && url) {
    return { label: 'DOI', value: url, href: url, mono: true, primary: true };
  }
  return { label: 'DOI', value: doi, mono: true, primary: true };
}

type DetailsInput = { attempt: SettledAttempt; target: NotificationTarget; registered: boolean };

function details({ attempt, target, registered }: DetailsInput): Detail[] {
  const rows = [
    doiDetail(attempt.doi, registered),
    { label: 'Submission', value: target.submissionTitle },
    { label: 'Site', value: target.siteTitle },
  ];
  if (!registered) {
    rows.push({ label: 'Started', value: dayAndTime(attempt.startedAt) });
  } else if (attempt.registeredAt) {
    rows.push({ label: 'Registered', value: day(attempt.registeredAt) });
  }
  return rows;
}

function buttonHref(email: FailureEmail, target: NotificationTarget) {
  if (email.button.opens === 'doiSettings') {
    return target.doiSettingsUrl;
  }
  return target.submissionUrl;
}

type FailedInput = { email: FailureEmail; attempt: SettledAttempt; target: NotificationTarget };

function failedNotification({ email, attempt, target }: FailedInput): DoiNotification {
  const opening: EmailPart[] = [
    'The DOI registration you started for ',
    { strong: target.submissionTitle },
    ` on ${target.siteTitle} didn’t finish.`,
  ];
  return {
    eventType: DOI_REGISTRATION_FAILED_EMAIL,
    subject: `${email.subject}: ${target.submissionTitle}`,
    ignoreUnsubscribe: true,
    templateProps: {
      preview: email.preview,
      heading: email.heading,
      paragraphs: [opening, email.middle],
      quote: email.quote,
      details: details({ attempt, target, registered: false }),
      button: { label: email.button.label, href: buttonHref(email, target) },
      reason: `${STARTED_IT} ${SENT_ANYWAY}`,
    },
  };
}

function registeredNotification(
  attempt: SettledAttempt,
  target: NotificationTarget,
): DoiNotification {
  const paragraphs: EmailPart[][] = [
    [
      'Crossref has registered the DOI for ',
      { strong: target.submissionTitle },
      ` on ${target.siteTitle}. It’s ready to cite and share, and it will keep pointing to the submission as new versions are published.`,
    ],
    ['The link can take a few minutes to start working while doi.org catches up.'],
  ];
  if (attempt.warning) {
    paragraphs.push([WARNING]);
  }
  return {
    eventType: DOI_REGISTERED_EMAIL,
    subject: `DOI registered: ${target.submissionTitle}`,
    ignoreUnsubscribe: false,
    templateProps: {
      preview: `${attempt.doi} is registered with Crossref and ready to cite.`,
      heading: 'Your DOI is registered',
      paragraphs,
      quote: attempt.warning ?? undefined,
      details: details({ attempt, target, registered: true }),
      button: { label: 'View the submission', href: target.submissionUrl },
      reason: STARTED_IT,
    },
  };
}

export function doiNotification(
  attempt: SettledAttempt,
  target: NotificationTarget,
): DoiNotification | null {
  if (attempt.status === DOI_DEPOSIT_STATUS.SUCCEEDED) {
    return registeredNotification(attempt, target);
  }
  if (attempt.status !== DOI_DEPOSIT_STATUS.FAILED) {
    return null;
  }
  const email = describeFailureEmail(attempt.error, target.siteTitle);
  if (!email) {
    return null;
  }
  return failedNotification({ email, attempt, target });
}
