import type { ReactNode } from 'react';
import {
  BrandEmail,
  EmailContent,
  brandContentStyles,
  lookById,
  partners,
  PARTNER_IDS,
} from '@curvenote/email';
import type {
  BrandEmailProps,
  EmailContentProps,
  Look,
  Partner,
  PartnerId,
} from '@curvenote/email';
import type { DefaultEmailProps } from './types.js';

const CURVENOTE_LOOK = 'gradient-top';
const PARTNER_LOOK = 'partner-band';

export function emailPartner(
  branding: DefaultEmailProps['branding'],
  assets: string,
): Partner | undefined {
  const id = branding?.brand;
  return isPartnerId(id) ? partners(assets)[id] : undefined;
}

function isPartnerId(id?: string): id is PartnerId {
  return !!id && (PARTNER_IDS as readonly string[]).includes(id);
}

export function emailLook(partner?: Partner): Look {
  return lookById(partner ? PARTNER_LOOK : CURVENOTE_LOOK);
}

type Tree = EmailContentProps['tree'];
type Paragraph = Extract<Tree['children'][number], { type: 'paragraph' }>;

export type MessagePart = string | { strong: string } | { text: string; href: string };

function textNode(value: string) {
  return { type: 'text' as const, value };
}

function inlineNode(part: MessagePart) {
  if (typeof part === 'string') return textNode(part);
  if ('strong' in part) return { type: 'strong' as const, children: [textNode(part.strong)] };
  return { type: 'link' as const, url: part.href, children: [textNode(part.text)] };
}

export function messageParagraph(parts: MessagePart[]): Paragraph {
  return { type: 'paragraph', children: parts.map(inlineNode) };
}

export function messageTree(paragraphs: MessagePart[][]): Tree {
  return { type: 'root', children: paragraphs.map(messageParagraph) };
}

export function paragraphsTree(paragraphs: string[]): Tree {
  return messageTree(paragraphs.map((value) => [value]));
}

export const EMAIL_PREFERENCES_PATH = '/app/settings/account#emails';

export function absoluteUrl(asBaseUrl: DefaultEmailProps['asBaseUrl'], href: string): string {
  return href.startsWith('/') && !href.startsWith('//') ? asBaseUrl(href) : href;
}

export type ScmsBrandEmailProps = DefaultEmailProps & {
  preview: string;
  subject?: string;
  heading: string;
  eyebrow?: string;
  paragraphs?: string[];
  // For a message with links, bold text or a quote; drawn instead of `paragraphs`.
  tree?: Tree;
  children?: ReactNode;
  details?: BrandEmailProps['details'];
  cta?: { label: string; href: string };
  footnote?: ReactNode;
  reason?: string;
  // False for an email sent whatever the recipient's preferences, such as a sign-in code.
  preferencesLink?: boolean;
  // `light` for content the frame doesn't draw, which can't follow the dark repaint.
  scheme?: BrandEmailProps['scheme'];
};

export function ScmsBrandEmail({
  asBaseUrl,
  branding,
  emailAssets,
  unsubscribeUrl,
  preview,
  subject,
  heading,
  eyebrow,
  paragraphs,
  tree,
  children,
  details,
  cta,
  footnote,
  reason,
  preferencesLink = true,
  scheme,
}: ScmsBrandEmailProps) {
  const partner = emailPartner(branding, emailAssets);
  const look = emailLook(partner);
  const content = tree ?? (paragraphs?.length ? paragraphsTree(paragraphs) : undefined);
  return (
    <BrandEmail
      look={look}
      scheme={scheme}
      assets={emailAssets}
      partner={partner}
      links={false}
      preview={preview}
      subject={subject ?? (heading || preview)}
      heading={heading}
      eyebrow={eyebrow}
      details={details}
      cta={cta ? { label: cta.label, href: absoluteUrl(asBaseUrl, cta.href) } : undefined}
      footnote={footnote}
      footer={{
        reason,
        preferences: preferencesLink ? asBaseUrl(EMAIL_PREFERENCES_PATH) : undefined,
        unsubscribe: unsubscribeUrl,
      }}
    >
      {content ? (
        <EmailContent
          tree={content}
          placeholders={false}
          styles={brandContentStyles(look, scheme === 'dark' ? 'dark' : 'light', partner)}
        />
      ) : null}
      {children}
    </BrandEmail>
  );
}
