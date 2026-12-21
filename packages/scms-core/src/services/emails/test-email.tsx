import { ScmsBrandEmail } from './brand.js';
import { platformTitle } from './subjects.js';
import type { CurvenoteTestEmailProps, DefaultEmailProps } from './types.js';

export const CurvenoteTestEmail = ({
  recipient,
  message,
  url,
  asBaseUrl,
  branding,
  emailAssets,
  unsubscribeUrl,
}: CurvenoteTestEmailProps & DefaultEmailProps) => {
  const title = platformTitle(branding);
  return (
    <ScmsBrandEmail
      asBaseUrl={asBaseUrl}
      branding={branding}
      emailAssets={emailAssets}
      unsubscribeUrl={unsubscribeUrl}
      preview={`${title} admin test email: ${message}`}
      heading={`${title} admin test email`}
      paragraphs={[`Hello ${recipient},`, message]}
      cta={{ label: `Go to ${title}`, href: url }}
      reason={`This is a test email sent from the ${title} admin system. If you didn't expect it, contact your system administrator.`}
    />
  );
};

export default CurvenoteTestEmail;
