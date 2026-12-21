import { ScmsBrandEmail } from './brand.js';
import { approvalRequestEmailSubject, platformTitle } from './subjects.js';
import type { DefaultEmailProps } from './types.js';

export interface UserApprovalRequestedEmailProps {
  userDisplayName: string;
  userEmail?: string;
  userProvider: string;
}

export const UserApprovalRequestedEmail = ({
  asBaseUrl,
  branding,
  emailAssets,
  userDisplayName,
  userEmail,
  userProvider,
}: UserApprovalRequestedEmailProps & DefaultEmailProps) => {
  const title = platformTitle(branding);
  return (
    <ScmsBrandEmail
      asBaseUrl={asBaseUrl}
      branding={branding}
      emailAssets={emailAssets}
      subject={approvalRequestEmailSubject(userDisplayName)}
      preview={`${userDisplayName} signed up for ${title} and needs an admin to approve them.`}
      eyebrow="New sign-up"
      heading={`${userDisplayName} is waiting for approval`}
      paragraphs={[
        `${userDisplayName} finished signing up for ${title}. They can’t sign in until an admin approves their account.`,
      ]}
      details={[
        { label: 'Name', value: userDisplayName, primary: true },
        ...(userEmail ? [{ label: 'Email', value: userEmail }] : []),
        { label: 'Signed up with', value: providerLabel(userProvider) },
      ]}
      cta={userEmail ? { label: 'Review the request', href: reviewPath(userEmail) } : undefined}
      footnote="When you approve them, we email them to say their account is ready."
      reason={`You’re getting this because this address receives ${title}’s sign-up requests.`}
      preferencesLink={false}
    />
  );
};

const USERS_PATH = '/app/platform/users';

const PROVIDER_LABELS: Record<string, string> = {
  orcid: 'ORCID',
  github: 'GitHub',
  google: 'Google',
  bluesky: 'Bluesky',
  okta: 'Okta',
  email: 'Email',
  'firebase-email': 'Email',
};

function reviewPath(search: string): string {
  return `${USERS_PATH}?search=${encodeURIComponent(search)}`;
}

function providerLabel(provider: string): string {
  return PROVIDER_LABELS[provider.trim().toLowerCase()] ?? provider;
}

export default UserApprovalRequestedEmail;
