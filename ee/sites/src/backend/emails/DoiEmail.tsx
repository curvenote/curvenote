import type { EmailContentProps } from '@curvenote/email';
import { ScmsBrandEmail, messageParagraph } from '@curvenote/scms-core/emails';
import type { DefaultEmailProps } from '@curvenote/scms-core';
import type { DoiEmailProps } from './types.js';

type Tree = EmailContentProps['tree'];

type Message = Pick<DoiEmailProps, 'paragraphs' | 'quote'>;

function doiTree({ paragraphs, quote }: Message): Tree {
  const children: Tree['children'] = paragraphs.map(messageParagraph);
  if (quote) {
    children.push({ type: 'blockquote', children: [messageParagraph([quote])] });
  }
  return { type: 'root', children };
}

export function DoiEmail({
  asBaseUrl,
  branding,
  emailAssets,
  unsubscribeUrl,
  preview,
  heading,
  paragraphs,
  quote,
  details,
  button,
  reason,
}: DoiEmailProps & DefaultEmailProps) {
  return (
    <ScmsBrandEmail
      asBaseUrl={asBaseUrl}
      branding={branding}
      emailAssets={emailAssets}
      unsubscribeUrl={unsubscribeUrl}
      preview={preview}
      eyebrow="DOI registration"
      heading={heading}
      tree={doiTree({ paragraphs, quote })}
      details={details}
      cta={button}
      reason={reason}
    />
  );
}
