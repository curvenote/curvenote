/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MystPackagePages } from './MystPackagePages';

describe('MystPackagePages', () => {
  it('shows a loading state before the outline arrives', () => {
    expect(renderToStaticMarkup(<MystPackagePages result={undefined} />)).toContain('Loading');
  });

  it('explains when the package contents could not be loaded', () => {
    expect(renderToStaticMarkup(<MystPackagePages result={{ error: 'CDN down' }} />)).toContain(
      'Couldn&#x27;t load the package contents',
    );
  });

  it('lists Abstract first, then the pages in order', () => {
    const html = renderToStaticMarkup(
      <MystPackagePages
        result={{
          pages: [
            { title: 'Methods', level: 1 },
            { title: 'Supplementary data', level: 1 },
          ],
          files: [],
        }}
      />,
    );
    expect(html.indexOf('Abstract')).toBeLessThan(html.indexOf('Methods'));
    expect(html.indexOf('Methods')).toBeLessThan(html.indexOf('Supplementary data'));
  });

  it('shows only Abstract for a package without other pages', () => {
    const html = renderToStaticMarkup(<MystPackagePages result={{ pages: [], files: [] }} />);
    expect(html.match(/<li/g)).toHaveLength(1);
    expect(html).toContain('Abstract');
  });

  it('counts Abstract with the other pages', () => {
    const html = renderToStaticMarkup(
      <MystPackagePages
        result={{
          pages: [
            { title: 'Methods', level: 1 },
            { title: 'Supplementary data', level: 1 },
          ],
          files: [],
        }}
      />,
    );
    expect(html).toContain('3 pages in this package');
  });

  it('counts a package with only Abstract as one page', () => {
    expect(renderToStaticMarkup(<MystPackagePages result={{ pages: [], files: [] }} />)).toContain(
      '1 page in this package',
    );
  });

  it('indents a level 2 page deeper than a level 1 page', () => {
    const html = renderToStaticMarkup(
      <MystPackagePages
        result={{
          pages: [
            { title: 'Supplementary data', level: 1 },
            { title: 'Table S1', level: 2 },
          ],
          files: [],
        }}
      />,
    );
    expect(html).toContain('padding-left:0rem">Supplementary data');
    expect(html).toContain('padding-left:1rem">Table S1');
  });
});
