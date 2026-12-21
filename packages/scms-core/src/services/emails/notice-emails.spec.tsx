// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { render } from '@react-email/components';
import { PARTNER_IDS } from '@curvenote/email';
import { SiteInvitationEmail } from './site-invitation.js';
import { WorkInvitationEmail } from './work-invitation.js';
import { UserApprovalRequestedEmail } from './user-approval-requested.js';
import { RequestHelpEmail } from './request-help.js';
import {
  addedByLabel,
  helpRequestEmailSubject,
  roleLabel,
  siteRoleEmailSubject,
  workRoleEmailSubject,
} from './subjects.js';
import { DEFAULT_EMAIL_ASSETS } from './assets.js';
import type { DefaultEmailProps } from './types.js';

const asBaseUrl = (path: string) => `https://scms.test${path}`;
const branding = { title: 'Test Platform' } as DefaultEmailProps['branding'];
const partnerId = PARTNER_IDS[0];
const partner = { title: 'Test Partner', brand: partnerId } as DefaultEmailProps['branding'];
const PARTNER_IMAGES = `cdn.curvenote.com/static/email/partners/${partnerId}/`;
const unsubscribeUrl = 'https://scms.test/unsubscribe?token=t';

describe('subjects for access and notices', () => {
  it('names who added someone, by name or else by email', () => {
    expect(addedByLabel('Ada', 'ada@test.org')).toBe('Ada');
    expect(addedByLabel(' ', 'ada@test.org')).toBe('ada@test.org');
    expect(addedByLabel(undefined, undefined)).toBeUndefined();
    expect(siteRoleEmailSubject('Test Journal', 'Ada')).toBe('Ada added you to Test Journal');
    expect(siteRoleEmailSubject('Test Journal')).toBe('You’ve been added to Test Journal');
    expect(workRoleEmailSubject('Cells', 'Ada')).toBe('Ada added you to “Cells”');
  });

  it('keeps a subject on one line', () => {
    expect(siteRoleEmailSubject('Test Journal', 'Ada\r\nBcc: x@y.z')).toBe(
      'Ada Bcc: x@y.z added you to Test Journal',
    );
  });

  it('capitalizes a role', () => {
    expect(roleLabel('submitter')).toBe('Submitter');
    expect(roleLabel('ADMIN')).toBe('Admin');
  });

  it('names the deployment in a help request subject', () => {
    expect(helpRequestEmailSubject('Ada', branding)).toBe('Help request from Ada on Test Platform');
  });
});

describe('SiteInvitationEmail', () => {
  const props = {
    asBaseUrl,
    emailAssets: DEFAULT_EMAIL_ASSETS,
    branding,
    unsubscribeUrl,
    siteName: 'Test Journal',
    siteUrl: 'https://scms.test/app/sites/test-journal',
    role: 'submitter',
    inviterName: 'Ada Lovelace',
    inviterEmail: 'ada@test.org',
    recipientName: 'Grace Hopper',
  };

  it('says who added them, to which site, as what', async () => {
    const html = await render(SiteInvitationEmail(props));
    expect(html).toMatch(/<h1[^>]*>You’ve been added to Test Journal<\/h1>/);
    expect(html).toContain('Hi Grace Hopper,');
    expect(html).toMatch(/Ada Lovelace added you to <strong[^>]*>Test Journal<\/strong>/);
    expect(html).toContain('as Submitter. You have access now');
    expect(html).toContain('href="https://scms.test/app/sites/test-journal"');
    expect(html).toContain('Go to Test Journal');
    expect(html).toContain('<title>Ada Lovelace added you to Test Journal</title>');
    expect(html).toContain('because Ada Lovelace added you to Test Journal');
    expect(html).toMatch(/href="https:\/\/scms.test\/unsubscribe\?token=t"[^>]*>Unsubscribe</);
  });

  it('reads without an inviter or a recipient name', async () => {
    const html = await render(
      SiteInvitationEmail({
        ...props,
        inviterName: undefined,
        inviterEmail: undefined,
        recipientName: undefined,
      }),
    );
    expect(html).toContain('Hi there,');
    expect(html).toContain('You’ve been added to <strong');
    expect(html).toContain('because you were added to Test Journal');
    expect(html).not.toContain('Added by');
  });

  it('falls back to the inviter’s email', async () => {
    const html = await render(SiteInvitationEmail({ ...props, inviterName: undefined }));
    expect(html).toContain('ada@test.org added you to');
  });

  it('leads with the partner’s brand on a partner deployment', async () => {
    const html = await render(SiteInvitationEmail({ ...props, branding: partner }));
    expect(html).toContain(PARTNER_IMAGES);
  });
});

describe('WorkInvitationEmail', () => {
  const props = {
    asBaseUrl,
    emailAssets: DEFAULT_EMAIL_ASSETS,
    branding,
    workTitle: 'Cells in Motion',
    workUrl: 'https://scms.test/app/works/w1',
    role: 'contributor',
    inviterName: 'Ada Lovelace',
  };

  it('says who added them, to which work, as what', async () => {
    const html = await render(WorkInvitationEmail(props));
    expect(html).toMatch(/<h1[^>]*>You’ve been added to a work<\/h1>/);
    expect(html).toMatch(/Ada Lovelace added you to <strong[^>]*>Cells in Motion<\/strong>/);
    expect(html).toContain('as Contributor.');
    expect(html).toContain('Open the work');
    expect(html).toContain('href="https://scms.test/app/works/w1"');
    expect(html).toContain('because Ada Lovelace added you to this work');
  });

  it('reads without an inviter', async () => {
    const html = await render(WorkInvitationEmail({ ...props, inviterName: undefined }));
    expect(html).toContain('You’ve been added to <strong');
    expect(html).toContain('because you were added to this work');
  });
});

describe('UserApprovalRequestedEmail', () => {
  const props = {
    asBaseUrl,
    emailAssets: DEFAULT_EMAIL_ASSETS,
    branding,
    userDisplayName: 'Maya Rivera',
    userEmail: 'maya+x@example.org',
    userProvider: 'orcid',
  };

  it('asks the admins to review the sign-up, linked to the user', async () => {
    const html = await render(UserApprovalRequestedEmail(props));
    expect(html).toMatch(/<h1[^>]*>Maya Rivera is waiting for approval<\/h1>/);
    expect(html).toContain('finished signing up for Test Platform');
    expect(html).toContain('ORCID');
    expect(html).toContain(
      'href="https://scms.test/app/platform/users?search=maya%2Bx%40example.org"',
    );
    expect(html).toContain('Review the request');
    expect(html).toContain('<title>Waiting for approval: Maya Rivera</title>');
  });

  it('has no preferences or unsubscribe link, even when given one', async () => {
    const html = await render(UserApprovalRequestedEmail({ ...props, unsubscribeUrl }));
    expect(html).not.toContain('Email preferences');
    expect(html).not.toContain('>Unsubscribe<');
  });

  it('has no review button without an email to search for', async () => {
    for (const userEmail of [undefined, '']) {
      const html = await render(UserApprovalRequestedEmail({ ...props, userEmail }));
      expect(html).not.toContain('Review the request');
    }
  });
});

describe('RequestHelpEmail', () => {
  const props = {
    asBaseUrl,
    emailAssets: DEFAULT_EMAIL_ASSETS,
    branding,
    userName: 'Maya Rivera',
    userEmail: 'maya@example.org',
    message: 'First line\nsame paragraph\n\nSecond <b>line</b>',
    currentPage: '/app/works/w1?tab=files',
  };

  it('quotes the message, with the page and a reply button', async () => {
    const html = await render(RequestHelpEmail(props));
    expect(html).toMatch(/<h1[^>]*>Maya Rivera asked for help<\/h1>/);
    expect(html).toContain('Maya Rivera sent this from Test Platform:');
    expect(html).toMatch(/First line<br[^>]*>same paragraph/);
    expect(html).toContain('Second &lt;b&gt;line&lt;/b&gt;');
    expect(html).toContain('href="https://scms.test/app/works/w1?tab=files"');
    expect(html).toContain('href="mailto:maya@example.org"');
    expect(html).toContain('Email Maya Rivera');
  });

  it('has no preferences or unsubscribe link, even when given one', async () => {
    const html = await render(RequestHelpEmail({ ...props, unsubscribeUrl }));
    expect(html).not.toContain('Email preferences');
    expect(html).not.toContain('unsubscribe?token');
  });

  it('quotes a message with braces as written', async () => {
    const html = await render(
      RequestHelpEmail({ ...props, message: 'Why does {{ author }} vanish?' }),
    );
    expect(html).toContain('Why does {{ author }} vanish?');
  });

  it('has no reply button without an email, and no page row without a page', async () => {
    const html = await render(
      RequestHelpEmail({ ...props, userEmail: undefined, currentPage: undefined }),
    );
    expect(html).not.toContain('mailto:');
    expect(html).not.toContain('>Page<');
  });

  it('shows a page that isn’t a path on this deployment without linking it', async () => {
    for (const currentPage of ['https://evil.test/login', '//evil.test/x']) {
      const html = await render(RequestHelpEmail({ ...props, currentPage }));
      expect(html).toContain(currentPage);
      expect(html).not.toContain('evil.test/login"');
      expect(html).not.toContain('href="//evil.test');
    }
  });
});
