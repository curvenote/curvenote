import { ScmsBrandEmail, messageParagraph } from './brand.js';
import type { ScmsBrandEmailProps } from './brand.js';
import { helpRequestEmailSubject, platformTitle } from './subjects.js';
import type { DefaultEmailProps } from './types.js';

export interface RequestHelpEmailProps {
  userName: string;
  userEmail?: string;
  message: string;
  currentPage?: string;
}

export const RequestHelpEmail = ({
  asBaseUrl,
  branding,
  emailAssets,
  userName,
  userEmail,
  message,
  currentPage,
}: RequestHelpEmailProps & DefaultEmailProps) => {
  const title = platformTitle(branding);
  const mailto = userEmail
    ? `mailto:${encodeURIComponent(userEmail).replace('%40', '@')}`
    : undefined;
  return (
    <ScmsBrandEmail
      asBaseUrl={asBaseUrl}
      branding={branding}
      emailAssets={emailAssets}
      subject={helpRequestEmailSubject(userName, branding)}
      preview={`${userName} asked for help on ${title}.`}
      eyebrow="Help request"
      heading={`${userName} asked for help`}
      tree={{
        type: 'root',
        children: [
          messageParagraph([`${userName} sent this from ${title}:`]),
          { type: 'blockquote', children: quotedParagraphs(message) },
        ],
      }}
      details={[
        { label: 'Name', value: userName, primary: true },
        ...(userEmail ? [{ label: 'Email', value: userEmail, href: mailto }] : []),
        ...(currentPage
          ? [
              {
                label: 'Page',
                value: currentPage,
                href: isAppPath(currentPage) ? asBaseUrl(currentPage) : undefined,
                mono: true,
              },
            ]
          : []),
      ]}
      cta={mailto ? { label: `Email ${userName}`, href: mailto } : undefined}
      reason={`You’re getting this because this address receives ${title}’s help requests.`}
      preferencesLink={false}
    />
  );
};

type Tree = NonNullable<ScmsBrandEmailProps['tree']>;
type Quoted = Extract<Tree['children'][number], { type: 'paragraph' }>;

function quotedParagraphs(message: string): Quoted[] {
  return message
    .split(/\r?\n\s*\r?\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => ({
      type: 'paragraph',
      children: paragraph
        .split(/\r?\n/)
        .flatMap((line, i) => [
          ...(i ? [{ type: 'break' as const }] : []),
          { type: 'text' as const, value: line },
        ]),
    }));
}

function isAppPath(page: string): boolean {
  return page.startsWith('/') && !page.startsWith('//') && !page.startsWith('/\\');
}

export default RequestHelpEmail;
