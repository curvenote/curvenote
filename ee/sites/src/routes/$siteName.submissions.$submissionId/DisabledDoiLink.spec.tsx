// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DisabledDoiLink } from './DisabledDoiLink.js';

const doi = '10.62329/abcd1234';

describe('DisabledDoiLink', () => {
  it('shows the DOI as a link that cannot be followed', () => {
    const html = renderToStaticMarkup(<DisabledDoiLink doi={doi} />);
    expect(html).toContain(doi);
    expect(html).toContain('role="link"');
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain('href=');
  });

  it('can be focused from the keyboard to read why', () => {
    const html = renderToStaticMarkup(<DisabledDoiLink doi={doi} />);
    expect(html).toContain('tabindex="0"');
  });
});
