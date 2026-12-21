import { ScmsBrandEmail } from './brand.js';
import { accessDetails, accessTree } from './access.js';
import { addedByLabel, roleLabel, workRoleEmailSubject } from './subjects.js';
import type { DefaultEmailProps } from './types.js';

export interface WorkInvitationEmailProps {
  workTitle: string;
  workUrl: string;
  role: string;
  inviterName?: string;
  inviterEmail?: string;
  recipientName?: string;
}

export const WorkInvitationEmail = ({
  asBaseUrl,
  branding,
  emailAssets,
  unsubscribeUrl,
  workTitle,
  workUrl,
  role,
  inviterName,
  inviterEmail,
  recipientName,
}: WorkInvitationEmailProps & DefaultEmailProps) => {
  const inviter = addedByLabel(inviterName, inviterEmail);
  const roleName = roleLabel(role);
  return (
    <ScmsBrandEmail
      asBaseUrl={asBaseUrl}
      branding={branding}
      emailAssets={emailAssets}
      unsubscribeUrl={unsubscribeUrl}
      subject={workRoleEmailSubject(workTitle, inviter)}
      preview={`You can work on it now, as ${roleName}.`}
      eyebrow="Work access"
      heading="You’ve been added to a work"
      tree={accessTree({ recipientName, inviter, target: workTitle, roleName })}
      details={accessDetails({ label: 'Work', target: workTitle, roleName, inviter })}
      cta={{ label: 'Open the work', href: workUrl }}
      reason={
        inviter
          ? `You’re getting this because ${inviter} added you to this work.`
          : 'You’re getting this because you were added to this work.'
      }
    />
  );
};

export default WorkInvitationEmail;
