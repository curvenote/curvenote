// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SiteLogo } from './SiteLogo.js';

describe('SiteLogo', () => {
  it('shows the light and dark logos when the site has both', () => {
    const html = renderToStaticMarkup(<SiteLogo logo="light.svg" logo_dark="dark.svg" />);
    expect(html).toContain('src="light.svg"');
    expect(html).toContain('src="dark.svg"');
  });

  it('shows only the dark logo when the site has no light logo', () => {
    const html = renderToStaticMarkup(<SiteLogo logo="" logo_dark="dark.svg" />);
    expect(html.match(/<img/g)).toHaveLength(1);
    expect(html).toContain('src="dark.svg"');
  });

  it('renders no image when the site has no logo', () => {
    expect(renderToStaticMarkup(<SiteLogo logo="" />)).toBe('');
    expect(renderToStaticMarkup(<SiteLogo />)).toBe('');
  });
});
