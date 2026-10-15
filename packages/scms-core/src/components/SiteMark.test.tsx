// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SiteMark } from './SiteMark.js';

describe('SiteMark', () => {
  it('shows the light and dark logos when the site has both', () => {
    const html = renderToStaticMarkup(
      <SiteMark title="Curve Space" logo="light.svg" logo_dark="dark.svg" />,
    );
    expect(html).toContain('src="light.svg"');
    expect(html).toContain('src="dark.svg"');
    expect(html).not.toContain('CS');
  });

  it('shows initials in light mode and the dark logo in dark mode when there is only a dark logo', () => {
    const html = renderToStaticMarkup(<SiteMark title="Curve Space" logo_dark="dark.svg" />);
    expect(html.match(/<img/g)).toHaveLength(1);
    expect(html).toContain('src="dark.svg"');
    expect(html).toContain('CS');
  });

  it('shows initials when the site has no logo', () => {
    const html = renderToStaticMarkup(<SiteMark title="Curve Space" />);
    expect(html).not.toContain('<img');
    expect(html).toContain('CS');
  });
});
