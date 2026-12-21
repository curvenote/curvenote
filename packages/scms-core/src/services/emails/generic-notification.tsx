import { Tailwind } from '@react-email/components';
import { ScmsBrandEmail } from './brand.js';
import type { DefaultEmailProps, GenericNotificationEmailProps } from './types.js';

// `Tailwind` wraps the whole frame so it finds the frame's `Head` for `sm:`/`hover:` classes.
// Drawn light only, since the frame can't repaint the extension's content for dark mode.
export function GenericNotificationEmail({
  previewText,
  heading,
  children,
  asBaseUrl,
  branding,
  emailAssets,
  unsubscribeUrl,
}: GenericNotificationEmailProps & DefaultEmailProps) {
  return (
    <Tailwind>
      <ScmsBrandEmail
        asBaseUrl={asBaseUrl}
        branding={branding}
        emailAssets={emailAssets}
        unsubscribeUrl={unsubscribeUrl}
        scheme="light"
        preview={previewText}
        heading={heading ?? ''}
      >
        {children}
      </ScmsBrandEmail>
    </Tailwind>
  );
}

export default GenericNotificationEmail;
