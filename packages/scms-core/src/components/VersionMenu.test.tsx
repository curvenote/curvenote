// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { VersionMenu } from './VersionMenu.js';

const versions = [
  { id: 'b', number: 2, detail: 'Nov 5, 2026' },
  { id: 'a', number: 1, detail: 'Nov 1, 2026' },
];

describe('VersionMenu', () => {
  it('shows the number of the version being viewed on its button', () => {
    const html = renderToStaticMarkup(
      <VersionMenu versions={versions} viewingId="a" hrefFor={(id) => `?version=${id}`} />,
    );
    expect(html).toContain('aria-label="Choose version"');
    expect(html).toMatch(/>v(<!-- -->)?1</);
    expect(html).not.toMatch(/>v(<!-- -->)?2</);
  });

  it('takes a label for its button', () => {
    const html = renderToStaticMarkup(
      <VersionMenu
        versions={versions}
        viewingId="b"
        hrefFor={(id) => id}
        label="Choose submission version"
      />,
    );
    expect(html).toContain('aria-label="Choose submission version"');
  });
});
