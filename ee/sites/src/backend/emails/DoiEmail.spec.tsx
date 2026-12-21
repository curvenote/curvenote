// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PARTNER_IDS } from '@curvenote/email';
import { DoiEmail } from './DoiEmail.js';
import type { DoiEmailProps } from './types.js';

const asBaseUrl = (path: string) => `https://app.test${path}`;
const emailAssets = 'https://cdn.curvenote.com/static/email';
const props: DoiEmailProps = {
  preview: 'Crossref found a problem with the metadata. Fix it and retry.',
  heading: 'Crossref rejected the metadata',
  paragraphs: [
    [
      'The DOI registration you started for ',
      { strong: 'Draft note 12' },
      ' on n.orth didn’t finish.',
    ],
    ['Email ', { text: 'support@curvenote.com', href: 'mailto:support@curvenote.com' }, '.'],
  ],
  details: [
    { label: 'DOI', value: '10.62329/abcd1234', mono: true, primary: true },
    { label: 'Submission', value: 'Draft note 12' },
  ],
  button: {
    label: 'Fix and retry',
    href: 'https://app.test/app/sites/north/submissions/sub-1',
  },
  reason: 'You’re getting this because you started this DOI registration.',
};

type Overrides = Partial<DoiEmailProps & { unsubscribeUrl: string; branding: Branding }>;
type Branding = Parameters<typeof DoiEmail>[0]['branding'];

function render(overrides: Overrides = {}) {
  return renderToStaticMarkup(
    <DoiEmail {...props} {...overrides} asBaseUrl={asBaseUrl} emailAssets={emailAssets} />,
  );
}

describe('DoiEmail', () => {
  it('draws the heading, the message and the reason in the brand frame', () => {
    const html = render();

    expect(html).toContain('Crossref rejected the metadata');
    expect(html).toContain('<strong');
    expect(html).toContain('Draft note 12');
    expect(html).toContain('href="mailto:support@curvenote.com"');
    expect(html).toContain('You’re getting this because you started this DOI registration.');
    expect(html).toContain('/brand/');
  });

  it('shows the details under their labels and links the button', () => {
    const html = render();

    expect(html).toContain('10.62329/abcd1234');
    expect(html).toContain('Submission');
    expect(html).toContain('href="https://app.test/app/sites/north/submissions/sub-1"');
    expect(html).toContain('Fix and retry');
  });

  it("quotes Crossref's words only when there are any", () => {
    expect(render()).not.toContain('Author name missing');
    expect(render({ quote: 'Author name missing' })).toContain('Author name missing');
  });

  it('offers to unsubscribe only when the email can be unsubscribed from', () => {
    const url = 'https://app.test/unsubscribe?token=t';

    expect(render()).not.toContain('unsubscribe?token');
    expect(render({ unsubscribeUrl: url })).toMatch(/unsubscribe\?token=t"[^>]*>Unsubscribe</);
  });

  it('links to the email preferences, like every SCMS email', () => {
    expect(render()).toContain('href="https://app.test/app/settings/account#emails"');
  });

  it('wears the partner look when the deployment names a partner brand', () => {
    const partnerId = PARTNER_IDS[0];
    const html = render({ branding: { title: 'Test Partner', brand: partnerId } as Branding });

    expect(html).toContain(`/static/email/partners/${partnerId}/logo-white.png`);
    expect(html).toContain('Crossref rejected the metadata');
  });
});
