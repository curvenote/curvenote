import { ScmsBrandEmail, messageTree } from './brand.js';
import { platformTitle, signInEmailSubject } from './subjects.js';
import type { MessagePart } from './brand.js';
import type { DefaultEmailProps } from './types.js';

export interface EmailSignInEmailProps {
  code: string;
  /** A sign-in link. Left out when the code confirms an address for someone signed in. */
  link?: string;
  /** The address it was sent to, named in the sign-in message. */
  email?: string;
}

/** The email behind email sign-in: a code, and a link for when it's opened on the same device. */
export const EmailSignInEmail = ({
  asBaseUrl,
  branding,
  emailAssets,
  code,
  link,
  email,
}: EmailSignInEmailProps & DefaultEmailProps) => {
  const title = platformTitle(branding);
  const host = new URL(asBaseUrl('/')).host;
  return (
    <ScmsBrandEmail
      asBaseUrl={asBaseUrl}
      branding={branding}
      emailAssets={emailAssets}
      subject={signInEmailSubject(branding)}
      preview={
        link && email
          ? `Sign in as ${email}. The link and the code work ${VALIDITY}.`
          : `Your ${title} code. It works ${VALIDITY}.`
      }
      eyebrow={link ? 'Sign in' : 'Your code'}
      heading={link ? `Sign in to ${title}` : `Your ${title} code`}
      tree={messageTree([signInMessage(link, email)])}
      details={[
        {
          label: link ? 'Or enter this code:' : 'Your code:',
          value: code,
          mono: true,
          primary: true,
          code: true,
        },
      ]}
      cta={link ? { label: 'Sign in', href: link } : undefined}
      footnote={FOOTNOTE}
      preferencesLink={false}
      reason={`You’re getting this because someone asked ${host} for a code for this address.`}
    />
  );
};

const VALIDITY = 'once, for the next 15 minutes';

const FOOTNOTE =
  'Didn’t ask for it? You can ignore this email. Don’t share this code with anyone: we’ll never ask you for it.';

function signInMessage(link: string | undefined, email: string | undefined): MessagePart[] {
  if (!link) return [`Use this code on the page where you asked for it. It works ${VALIDITY}.`];
  const as: MessagePart[] = email ? [' as ', { strong: email }] : [];
  return ['Use the button to sign in', ...as, `. The link and the code work ${VALIDITY}.`];
}

export default EmailSignInEmail;
