// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { render } from '@react-email/components';
import { PARTNER_IDS } from '@curvenote/email';
import { EmailSignInEmail } from './email-sign-in.js';
import { WelcomeEmail } from './welcome.js';
import { SubmissionPublishedEmail } from './submission-published.js';
import { DEFAULT_EMAIL_ASSETS } from './assets.js';
import type { DefaultEmailProps } from './types.js';

const asBaseUrl = (path: string) => `https://scms.test${path}`;
const branding = { title: 'Test Platform' } as DefaultEmailProps['branding'];
const partnerId = PARTNER_IDS[0];
const partner = { title: 'Test Partner', brand: partnerId } as DefaultEmailProps['branding'];
const CURVENOTE_IMAGES = 'https://cdn.curvenote.com/static/email/brand/';
const PARTNER_IMAGES = `cdn.curvenote.com/static/email/partners/${partnerId}/`;

describe('EmailSignInEmail', () => {
  const props = { asBaseUrl, emailAssets: DEFAULT_EMAIL_ASSETS, branding, code: '482913' };

  it('signs in with the button or the code, for the address it was sent to', async () => {
    const html = await render(
      EmailSignInEmail({ ...props, link: 'https://scms.test/login/confirm?t=x', email: 'a@b.org' }),
    );
    expect(html).toMatch(/<h1[^>]*>Sign in to Test Platform<\/h1>/);
    expect(html).toMatch(/<strong[^>]*>a@b.org<\/strong>/);
    expect(html).toContain('href="https://scms.test/login/confirm?t=x"');
    expect(html).toContain('Or enter this code:');
    expect(html).toContain('482913');
    expect(html).toContain('Sign in as a@b.org. The link and the code work once');
    expect(html).toContain('<title>Your Test Platform code</title>');
    expect(html).toContain('someone asked scms.test for a code');
    expect(html).toContain(CURVENOTE_IMAGES);
  });

  it('is only a code, with no button, when it confirms an address', async () => {
    const html = await render(EmailSignInEmail(props));
    expect(html).toMatch(/<h1[^>]*>Your Test Platform code<\/h1>/);
    expect(html).toContain('Your code:');
    expect(html).not.toContain('>Sign in<');
    expect(html).not.toContain('Or enter this code:');
  });

  it('keeps the code out of the inbox preview', async () => {
    const html = await render(EmailSignInEmail(props));
    expect(html).toContain('Your Test Platform code. It works once');
    expect(html.match(/482913/g)).toHaveLength(1);
  });

  it('has no unsubscribe or preferences link, since it’s sent whatever the preferences', async () => {
    const html = await render(EmailSignInEmail(props));
    expect(html).not.toContain('>Unsubscribe<');
    expect(html).not.toContain('Email preferences');
    expect(html).not.toContain('/app/settings/account');
  });

  it('leads with the partner’s brand on a partner deployment', async () => {
    const html = await render(EmailSignInEmail({ ...props, branding: partner }));
    expect(html).toContain(PARTNER_IMAGES);
    expect(html).toContain('Your Test Partner code');
  });
});

describe('WelcomeEmail', () => {
  it('welcomes someone new, with a button to the app', async () => {
    const html = await render(
      WelcomeEmail({ asBaseUrl, emailAssets: DEFAULT_EMAIL_ASSETS, branding }),
    );
    expect(html).toMatch(/<h1[^>]*>Welcome to Test Platform<\/h1>/);
    expect(html).toContain('href="https://scms.test/app"');
    expect(html).toContain('Open Test Platform');
    expect(html).toContain('<title>Welcome to Test Platform</title>');
    expect(html).toContain('because you just joined Test Platform');
    expect(html).toContain(CURVENOTE_IMAGES);
  });

  it('tells someone their account is approved', async () => {
    const html = await render(
      WelcomeEmail({ asBaseUrl, emailAssets: DEFAULT_EMAIL_ASSETS, branding, approval: true }),
    );
    expect(html).toMatch(/<h1[^>]*>Your account is approved<\/h1>/);
    expect(html).toContain('an administrator approved your Test Platform account');
    expect(html).toContain('<title>Your Test Platform account is approved</title>');
  });

  it('shows the deployment’s welcome video thumbnail, linked to the app', async () => {
    const withVideo = {
      ...branding,
      welcome: { videos: [{ title: 'Tour', thumbnail: 'https://img.test/t.png' }] },
    } as DefaultEmailProps['branding'];
    const html = await render(
      WelcomeEmail({ asBaseUrl, emailAssets: DEFAULT_EMAIL_ASSETS, branding: withVideo }),
    );
    expect(html).toMatch(/<img[^>]*alt="Tour"[^>]*src="https:\/\/img.test\/t.png"/);
    const relative = {
      ...branding,
      welcome: { videos: [{ title: 'Tour', thumbnail: '/static/t.png' }] },
    } as DefaultEmailProps['branding'];
    const relativeHtml = await render(
      WelcomeEmail({ asBaseUrl, emailAssets: DEFAULT_EMAIL_ASSETS, branding: relative }),
    );
    expect(relativeHtml).toContain('src="https://scms.test/static/t.png"');
    const without = await render(
      WelcomeEmail({ asBaseUrl, emailAssets: DEFAULT_EMAIL_ASSETS, branding }),
    );
    expect(without).not.toContain('img.test');
  });

  it('links to unsubscribe when sent with a link', async () => {
    const html = await render(
      WelcomeEmail({
        asBaseUrl,
        emailAssets: DEFAULT_EMAIL_ASSETS,
        branding,
        unsubscribeUrl: 'https://scms.test/unsubscribe?token=t',
      }),
    );
    expect(html).toMatch(/href="https:\/\/scms.test\/unsubscribe\?token=t"[^>]*>Unsubscribe</);
  });

  it('leads with the partner’s brand on a partner deployment', async () => {
    const html = await render(
      WelcomeEmail({ asBaseUrl, emailAssets: DEFAULT_EMAIL_ASSETS, branding: partner }),
    );
    expect(html).toContain(PARTNER_IMAGES);
  });
});

describe('SubmissionPublishedEmail', () => {
  const props = {
    asBaseUrl,
    emailAssets: DEFAULT_EMAIL_ASSETS,
    branding,
    submissionTitle: 'Cells in Motion',
    siteTitle: 'Test Journal',
    publishedUrl: 'https://journal.test/articles/1',
    authorName: 'Ada Lovelace',
  };

  it('congratulates the author and links to the article', async () => {
    const html = await render(SubmissionPublishedEmail(props));
    expect(html).toMatch(/<h1[^>]*>Your article is published<\/h1>/);
    expect(html).toContain('Congratulations, Ada Lovelace.');
    expect(html).toMatch(/<strong[^>]*>Cells in Motion<\/strong>/);
    expect(html).toContain('Read the article');
    expect(html).toContain('href="https://journal.test/articles/1"');
    expect(html).toContain('journal.test/articles/1<');
    expect(html).toContain('<title>Published: Cells in Motion</title>');
  });

  it('greets an author without a name', async () => {
    const html = await render(SubmissionPublishedEmail({ ...props, authorName: undefined }));
    expect(html).toContain('Congratulations, there.');
    const blank = await render(SubmissionPublishedEmail({ ...props, authorName: '  ' }));
    expect(blank).toContain('Congratulations, there.');
  });

  it('makes a path on this deployment an absolute link', async () => {
    const html = await render(SubmissionPublishedEmail({ ...props, publishedUrl: '/articles/1' }));
    expect(html).toContain('href="https://scms.test/articles/1"');
    expect(html).not.toContain('href="/articles/1"');
  });

  it('leads with the partner’s brand on a partner deployment', async () => {
    const html = await render(SubmissionPublishedEmail({ ...props, branding: partner }));
    expect(html).toContain(PARTNER_IMAGES);
  });
});
