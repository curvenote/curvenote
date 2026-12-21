import { ScmsBrandEmail, absoluteUrl, messageTree } from './brand.js';
import { publishedEmailSubject } from './subjects.js';
import type { DefaultEmailProps } from './types.js';

export interface SubmissionPublishedEmailProps {
  submissionTitle: string;
  siteTitle: string;
  publishedUrl: string;
  authorName?: string;
}

export const SubmissionPublishedEmail = ({
  asBaseUrl,
  branding,
  emailAssets,
  unsubscribeUrl,
  submissionTitle,
  siteTitle,
  publishedUrl,
  authorName,
}: SubmissionPublishedEmailProps & DefaultEmailProps) => {
  const href = absoluteUrl(asBaseUrl, publishedUrl);
  return (
    <ScmsBrandEmail
      asBaseUrl={asBaseUrl}
      branding={branding}
      emailAssets={emailAssets}
      unsubscribeUrl={unsubscribeUrl}
      preview={`Your article is live on ${siteTitle}, ready to read and share.`}
      subject={publishedEmailSubject(submissionTitle)}
      eyebrow="Published"
      heading="Your article is published"
      tree={messageTree([
        [
          `Congratulations, ${authorName?.trim() || DEFAULT_GREETING_NAME}. `,
          { strong: submissionTitle },
          ` is now published on ${siteTitle}, with you listed as an author.`,
        ],
        [SHARE_PARAGRAPH],
      ])}
      details={[
        { label: 'Article', value: submissionTitle, primary: true },
        { label: 'Published in', value: siteTitle },
        { label: 'Link', value: withoutProtocol(href), href },
      ]}
      cta={{ label: 'Read the article', href }}
      reason="You’re getting this because you’re listed as an author of this article."
    />
  );
};

const DEFAULT_GREETING_NAME = 'there';

const SHARE_PARAGRAPH =
  'Share the link with your lab, your collaborators and anyone following your work.';

function withoutProtocol(url: string): string {
  return url.replace(/^https?:\/\//, '');
}

export default SubmissionPublishedEmail;
