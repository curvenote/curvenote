import { DOI_DEPOSIT_STATUS } from '@curvenote/scms-core';
import type { DefaultEmailProps } from '@curvenote/scms-core';
import { doiNotification } from '../registration/notification.js';
import type { DoiNotification } from '../registration/notification.js';
import { DoiEmail } from './DoiEmail.js';

type SubmissionFields = {
  submissionTitle: string;
  siteTitle: string;
  doi: string;
  submissionUrl: string;
};

function drawNotification(notification: DoiNotification | null, defaults: DefaultEmailProps) {
  if (!notification) {
    throw new Error('No email is sent for this failure');
  }
  let unsubscribeUrl = defaults.unsubscribeUrl;
  if (notification.ignoreUnsubscribe) {
    unsubscribeUrl = undefined;
  }
  return (
    <DoiEmail
      {...notification.templateProps}
      asBaseUrl={defaults.asBaseUrl}
      branding={defaults.branding}
      emailAssets={defaults.emailAssets}
      unsubscribeUrl={unsubscribeUrl}
    />
  );
}

export type FailedDoiEmailFields = SubmissionFields & {
  doiSettingsUrl: string;
  error: string;
  startedAt: string;
};

export function FailedDoiEmailExample(props: FailedDoiEmailFields & DefaultEmailProps) {
  const notification = doiNotification(
    {
      status: DOI_DEPOSIT_STATUS.FAILED,
      error: props.error,
      warning: null,
      doi: props.doi,
      startedAt: props.startedAt,
      registeredAt: null,
    },
    {
      submissionTitle: props.submissionTitle,
      siteTitle: props.siteTitle,
      submissionUrl: props.submissionUrl,
      doiSettingsUrl: props.doiSettingsUrl,
    },
  );
  return drawNotification(notification, props);
}

export type RegisteredDoiEmailFields = SubmissionFields & {
  warning?: string;
  registeredAt: string;
};

export function RegisteredDoiEmailExample(props: RegisteredDoiEmailFields & DefaultEmailProps) {
  const notification = doiNotification(
    {
      status: DOI_DEPOSIT_STATUS.SUCCEEDED,
      error: null,
      warning: props.warning || null,
      doi: props.doi,
      startedAt: props.registeredAt,
      registeredAt: props.registeredAt,
    },
    {
      submissionTitle: props.submissionTitle,
      siteTitle: props.siteTitle,
      submissionUrl: props.submissionUrl,
      doiSettingsUrl: '',
    },
  );
  return drawNotification(notification, props);
}
