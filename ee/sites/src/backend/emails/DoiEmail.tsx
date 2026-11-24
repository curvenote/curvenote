import { BrandEmail, EmailContent, brandContentStyles, lookById } from '@curvenote/email';
import type { EmailContentProps } from '@curvenote/email';
import type { DefaultEmailProps } from '@curvenote/scms-core';
import type { DoiEmailProps, EmailPart } from './types.js';

type Tree = EmailContentProps['tree'];
type Paragraph = Extract<Tree['children'][number], { type: 'paragraph' }>;

const BRAND_ASSETS = 'https://cdn.curvenote.com/static/email';
const LOOK = lookById('gradient-top');
const CONTENT_STYLES = brandContentStyles(LOOK, 'light');

function text(value: string) {
  return { type: 'text' as const, value };
}

function inline(part: EmailPart) {
  if (typeof part === 'string') {
    return text(part);
  }
  if ('strong' in part) {
    return { type: 'strong' as const, children: [text(part.strong)] };
  }
  return { type: 'link' as const, url: part.href, children: [text(part.text)] };
}

function paragraph(parts: EmailPart[]): Paragraph {
  return { type: 'paragraph', children: parts.map(inline) };
}

type Message = Pick<DoiEmailProps, 'paragraphs' | 'quote'>;

function messageTree({ paragraphs, quote }: Message): Tree {
  const children: Tree['children'] = paragraphs.map(paragraph);
  if (quote) {
    children.push({ type: 'blockquote', children: [paragraph([quote])] });
  }
  return { type: 'root', children };
}

export function DoiEmail({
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
    <BrandEmail
      look={LOOK}
      assets={BRAND_ASSETS}
      preview={preview}
      eyebrow="DOI registration"
      heading={heading}
      details={details}
      cta={button}
      footer={{ reason, unsubscribe: unsubscribeUrl }}
    >
      <EmailContent tree={messageTree({ paragraphs, quote })} styles={CONTENT_STYLES} />
    </BrandEmail>
  );
}
