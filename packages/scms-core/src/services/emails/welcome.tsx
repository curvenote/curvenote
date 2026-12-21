import { Img, Link, Section } from '@react-email/components';
import { ScmsBrandEmail, absoluteUrl } from './brand.js';
import { platformTitle, welcomeEmailSubject } from './subjects.js';
import type { DefaultEmailProps } from './types.js';

export interface WelcomeEmailProps {
  approval?: boolean;
}

export const WelcomeEmail = ({
  asBaseUrl,
  branding,
  emailAssets,
  unsubscribeUrl,
  approval,
}: WelcomeEmailProps & DefaultEmailProps) => {
  const title = platformTitle(branding);
  const video = branding?.welcome?.videos?.[0];
  return (
    <ScmsBrandEmail
      asBaseUrl={asBaseUrl}
      branding={branding}
      emailAssets={emailAssets}
      unsubscribeUrl={unsubscribeUrl}
      subject={welcomeEmailSubject(branding, approval)}
      preview={
        approval ? `You can now use your ${title} account` : `Your ${title} account is ready`
      }
      eyebrow={approval ? 'Account approved' : 'Welcome'}
      heading={approval ? 'Your account is approved' : `Welcome to ${title}`}
      paragraphs={
        approval
          ? [`Good news: your account has been approved, and you can now use ${title}.`]
          : [`We’re glad you’re here. Your ${title} account is ready to use.`]
      }
      cta={{ label: `Open ${title}`, href: APP_PATH }}
      reason={
        approval
          ? `You’re getting this because an administrator approved your ${title} account.`
          : `You’re getting this because you just joined ${title}.`
      }
    >
      {video?.thumbnail ? (
        <Section style={VIDEO_SECTION}>
          <Link href={asBaseUrl(APP_PATH)}>
            <Img
              src={absoluteUrl(asBaseUrl, video.thumbnail)}
              alt={video.title ?? DEFAULT_VIDEO_TITLE}
              width={VIDEO_WIDTH}
              height={VIDEO_HEIGHT}
              style={VIDEO_IMAGE}
            />
          </Link>
        </Section>
      ) : null}
    </ScmsBrandEmail>
  );
};

const APP_PATH = '/app';
const DEFAULT_VIDEO_TITLE = 'Welcome video';
const VIDEO_WIDTH = 400;
const VIDEO_HEIGHT = 225;
const VIDEO_SECTION = { margin: '8px 0 24px' };
const VIDEO_IMAGE = { display: 'block', maxWidth: '100%', height: 'auto' };

export default WelcomeEmail;
