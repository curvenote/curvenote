import { ScmsBrandEmail } from './brand.js';
import { accessDetails, accessTree } from './access.js';
import { addedByLabel, roleLabel, siteRoleEmailSubject } from './subjects.js';
import type { DefaultEmailProps } from './types.js';

export interface SiteInvitationEmailProps {
  siteName: string;
  siteUrl: string;
  role: string;
  inviterName?: string;
  inviterEmail?: string;
  recipientName?: string;
}

export const SiteInvitationEmail = ({
  asBaseUrl,
  branding,
  emailAssets,
  unsubscribeUrl,
  siteName,
  siteUrl,
  role,
  inviterName,
  inviterEmail,
  recipientName,
}: SiteInvitationEmailProps & DefaultEmailProps) => {
  const inviter = addedByLabel(inviterName, inviterEmail);
  const roleName = roleLabel(role);
  return (
    <ScmsBrandEmail
      asBaseUrl={asBaseUrl}
      branding={branding}
      emailAssets={emailAssets}
      unsubscribeUrl={unsubscribeUrl}
      subject={siteRoleEmailSubject(siteName, inviter)}
      preview={`You can work on ${siteName} now, as ${roleName}.`}
      eyebrow="Site access"
      heading={`You’ve been added to ${siteName}`}
      tree={accessTree({ recipientName, inviter, target: siteName, roleName })}
      details={accessDetails({ label: 'Site', target: siteName, roleName, inviter })}
      cta={{ label: `Go to ${siteName}`, href: siteUrl }}
      reason={
        inviter
          ? `You’re getting this because ${inviter} added you to ${siteName}.`
          : `You’re getting this because you were added to ${siteName}.`
      }
    />
  );
};

export default SiteInvitationEmail;
