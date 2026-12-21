// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { render, Text } from '@react-email/components';
import { CurvenoteTestEmail } from './test-email.js';
import { GenericNotificationEmail } from './generic-notification.js';
import { PARTNER_IDS } from '@curvenote/email';
import { ScmsBrandEmail, absoluteUrl, emailPartner } from './brand.js';
import { DEFAULT_EMAIL_ASSETS, emailAssetsUrl } from './assets.js';
import type { DefaultEmailProps } from './types.js';

const asBaseUrl = (path: string) => `https://scms.test${path}`;
const branding = { title: 'Test Platform', theme: 'curvenote' } as DefaultEmailProps['branding'];
const partnerId = PARTNER_IDS[0];
const partner = { title: 'Test Partner', brand: partnerId } as DefaultEmailProps['branding'];

describe('emailPartner', () => {
  it('is the partner the config names, and none without one', () => {
    expect(emailPartner(partner, DEFAULT_EMAIL_ASSETS)?.id).toBe(partnerId);
    expect(emailPartner(branding, DEFAULT_EMAIL_ASSETS)).toBeUndefined();
    expect(emailPartner(undefined, DEFAULT_EMAIL_ASSETS)).toBeUndefined();
    expect(
      emailPartner({ brand: 'curvenote' } as DefaultEmailProps['branding'], DEFAULT_EMAIL_ASSETS),
    ).toBeUndefined();
    expect(
      emailPartner(
        { brand: 'constructor' } as unknown as DefaultEmailProps['branding'],
        DEFAULT_EMAIL_ASSETS,
      ),
    ).toBeUndefined();
  });
});

describe('emailAssetsUrl', () => {
  it('is static/email on the deployment’s CDN, and Curvenote’s without one', () => {
    expect(emailAssetsUrl('https://cdn.example.org')).toBe('https://cdn.example.org/static/email');
    expect(emailAssetsUrl('https://cdn.example.org/')).toBe('https://cdn.example.org/static/email');
    expect(emailAssetsUrl(undefined)).toBe('https://cdn.curvenote.com/static/email');
    expect(emailAssetsUrl(' ')).toBe('https://cdn.curvenote.com/static/email');
  });
});

describe('on a partner deployment', () => {
  it('leads with the partner’s brand and images', async () => {
    const html = await render(
      CurvenoteTestEmail({
        asBaseUrl,
        emailAssets: DEFAULT_EMAIL_ASSETS,
        branding: partner,
        recipient: 'Ada Lovelace',
        message: 'A test message',
        url: '/app',
      }),
    );
    expect(html).toContain(`cdn.curvenote.com/static/email/partners/${partnerId}/logo-white.png`);
    expect(html).toContain('Test Partner admin test email');
    expect(html).not.toContain('Getting started');
  });

  it('loads its images from the deployment’s own CDN', async () => {
    const html = await render(
      CurvenoteTestEmail({
        asBaseUrl,
        branding: partner,
        emailAssets: 'https://cdn.example.org/static/email',
        recipient: 'Ada Lovelace',
        message: 'A test message',
        url: '/app',
      }),
    );
    expect(html).toContain(
      `https://cdn.example.org/static/email/partners/${partnerId}/logo-white.png`,
    );
    expect(html).not.toContain('cdn.curvenote.com');
  });
});

describe('CurvenoteTestEmail', () => {
  const props = {
    asBaseUrl,
    emailAssets: DEFAULT_EMAIL_ASSETS,
    branding,
    recipient: 'Ada Lovelace',
    message: 'A test message',
    url: 'https://scms.test/',
  };

  it('draws the message in the brand frame, named for the deployment', async () => {
    const html = await render(CurvenoteTestEmail(props));
    expect(html).toContain('Test Platform admin test email');
    expect(html).toContain('Hello Ada Lovelace,');
    expect(html).toContain('A test message');
    expect(html).toContain('Go to Test Platform');
    expect(html).toContain('href="https://scms.test/"');
    expect(html).toContain('https://cdn.curvenote.com/static/email/brand/');
  });

  it('always links to email preferences, and to unsubscribe only when sent with a link', async () => {
    const without = await render(CurvenoteTestEmail(props));
    expect(without).toMatch(
      /href="https:\/\/scms.test\/app\/settings\/account#emails"[^>]*>Email preferences</,
    );
    expect(without).not.toContain('unsubscribe?token');
    const withLink = await render(
      CurvenoteTestEmail({ ...props, unsubscribeUrl: 'https://scms.test/unsubscribe?token=t' }),
    );
    expect(withLink).toMatch(/href="https:\/\/scms.test\/unsubscribe\?token=t"[^>]*>Unsubscribe</);
  });

  it('makes a path on this deployment an absolute link', async () => {
    const html = await render(CurvenoteTestEmail({ ...props, url: '/app' }));
    expect(html).toContain('href="https://scms.test/app"');
  });

  it('draws a message with links and bold text from a tree', async () => {
    const html = await render(
      ScmsBrandEmail({
        asBaseUrl,
        emailAssets: DEFAULT_EMAIL_ASSETS,
        branding,
        preview: 'Preview',
        heading: 'Heading',
        tree: {
          type: 'root',
          children: [
            {
              type: 'paragraph',
              children: [
                { type: 'strong', children: [{ type: 'text', value: 'Bold' }] },
                {
                  type: 'link',
                  url: 'https://example.com',
                  children: [{ type: 'text', value: 'a link' }],
                },
              ],
            },
          ],
        },
      }),
    );
    expect(html).toMatch(/<strong[^>]*>Bold<\/strong>/);
    expect(html).toContain('href="https://example.com"');
  });

  it('leaves a protocol-relative link alone', () => {
    expect(absoluteUrl(asBaseUrl, '//example.com/x')).toBe('//example.com/x');
  });
});

describe('GenericNotificationEmail', () => {
  it('draws an extension’s own content, its Tailwind classes inlined, with no heading of its own', async () => {
    const html = await render(
      GenericNotificationEmail({
        asBaseUrl,
        emailAssets: DEFAULT_EMAIL_ASSETS,
        branding,
        previewText: 'Help requested',
        children: <Text className="text-[14px] text-black">From the extension</Text>,
      }),
    );
    expect(html).toContain('From the extension');
    expect(html).toContain('font-size:14px');
    expect(html).not.toContain('<h1');
    expect(html).toContain('<title>Help requested</title>');
  });

  it('keeps an extension’s responsive and hover classes, in the head', async () => {
    const html = await render(
      GenericNotificationEmail({
        asBaseUrl,
        emailAssets: DEFAULT_EMAIL_ASSETS,
        branding,
        previewText: 'P',
        children: <Text className="text-sm hover:underline sm:text-lg">Variant</Text>,
      }),
    );
    expect(html).toContain('Variant');
    expect(html).not.toContain('data-msg');
    expect(html).toMatch(/<head>[\s\S]*hover_underline:hover[\s\S]*<\/head>/);
  });

  it('is drawn light only, so content it did not draw is never repainted dark', async () => {
    const html = await render(
      GenericNotificationEmail({
        asBaseUrl,
        emailAssets: DEFAULT_EMAIL_ASSETS,
        branding,
        previewText: 'P',
        children: <Text>x</Text>,
      }),
    );
    expect(html).toContain('name="color-scheme" content="light"');
    expect(html).not.toContain('prefers-color-scheme: dark');
  });

  it('draws a heading when given one', async () => {
    const html = await render(
      GenericNotificationEmail({
        asBaseUrl,
        emailAssets: DEFAULT_EMAIL_ASSETS,
        branding,
        previewText: 'Help requested',
        heading: 'Help requested',
        children: <Text>Body</Text>,
      }),
    );
    expect(html).toMatch(/<h1[^>]*>Help requested<\/h1>/);
  });
});
