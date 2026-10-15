/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import type { CurvenoteSiteManifest } from '@curvenote/cdn';
import { mystPackageOutline } from './mystPackageOutline';

function manifest(config: object) {
  return config as unknown as CurvenoteSiteManifest;
}

describe('mystPackageOutline', () => {
  it('lists the pages of the first project only', () => {
    const outline = mystPackageOutline(
      manifest({
        projects: [
          { pages: [{ title: 'Methods', level: 1 }] },
          { pages: [{ title: 'Other project', level: 1 }] },
        ],
      }),
    );
    expect(outline.pages.map((page) => page.title)).toEqual(['Methods']);
  });

  it('has no pages when the package has no project', () => {
    expect(mystPackageOutline(manifest({}))).toEqual({ pages: [] });
  });

  it('keeps folders and levels so the table of contents keeps its shape', () => {
    const outline = mystPackageOutline(
      manifest({
        projects: [
          {
            pages: [
              { title: 'Supplementary data', level: 1 },
              { title: 'Table S1', slug: 'table-s1', level: 2 },
            ],
          },
        ],
      }),
    );
    expect(outline.pages).toEqual([
      { title: 'Supplementary data', level: 1 },
      { title: 'Table S1', level: 2 },
    ]);
  });

  it('drops thumbnails, so signed CDN links never reach the browser', () => {
    const outline = mystPackageOutline(
      manifest({
        projects: [
          {
            pages: [
              {
                title: 'Methods',
                level: 1,
                slug: 'methods',
                thumbnail: 'https://prv.curvenote.com/abc/thumb.png?Signature=x',
              },
            ],
          },
        ],
      }),
    );
    expect(JSON.stringify(outline)).not.toContain('Signature');
  });
});
