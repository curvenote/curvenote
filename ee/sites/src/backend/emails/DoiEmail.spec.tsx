// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DoiEmail } from './DoiEmail.js';
import type { DoiEmailProps } from './types.js';

const asBaseUrl = (path: string) => `https://app.test${path}`;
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

function render(overrides: Partial<DoiEmailProps & { unsubscribeUrl: string }> = {}) {
  return renderToStaticMarkup(<DoiEmail {...props} {...overrides} asBaseUrl={asBaseUrl} />);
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
    expect(render({ unsubscribeUrl: url })).toContain(`href="${url}"`);
  });
});
