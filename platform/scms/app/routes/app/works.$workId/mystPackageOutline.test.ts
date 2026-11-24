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
    expect(mystPackageOutline(manifest({}))).toEqual({ pages: [], files: [] });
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

  it('lists the files the package exports and offers, by name, once each and without links', () => {
    const outline = mystPackageOutline(
      manifest({
        projects: [
          {
            pages: [],
            exports: [
              {
                filename: 'article.pdf',
                format: 'pdf',
                url: 'https://prv.curvenote.com/a.pdf?Signature=x',
              },
              { filename: 'article.docx', format: 'docx', url: '/b.docx' },
            ],
            downloads: [
              { title: 'PDF', filename: 'article.pdf', url: '/a.pdf' },
              { title: 'Data', filename: 'data.zip', url: '/data.zip' },
              { title: 'Site', url: 'https://example.org' },
            ],
          },
        ],
      }),
    );
    expect(outline.files).toEqual([
      { filename: 'article.pdf', format: 'pdf' },
      { filename: 'article.docx', format: 'docx' },
      { filename: 'data.zip' },
    ]);
    expect(JSON.stringify(outline)).not.toContain('Signature');
  });

  it('marks the pages whose source is a Jupyter notebook, the abstract included', () => {
    const outline = mystPackageOutline(
      manifest({
        projects: [
          {
            toc: [
              { file: 'index.ipynb' },
              { file: 'methods.md' },
              { title: 'Analysis', children: [{ file: 'analysis/run.IPYNB' }] },
            ],
            pages: [
              { title: 'Methods', level: 1 },
              { title: 'Analysis', level: 1 },
              { title: 'Run', level: 2 },
            ],
          },
        ],
      }),
    );
    expect(outline.indexNotebook).toBe(true);
    expect(outline.pages).toEqual([
      { title: 'Methods', level: 1 },
      { title: 'Analysis', level: 1 },
      { title: 'Run', level: 2, notebook: true },
    ]);
  });

  it('marks no notebooks when the toc and the pages do not line up', () => {
    const outline = mystPackageOutline(
      manifest({
        projects: [
          {
            toc: [{ file: 'index.md' }, { file: 'a.ipynb' }, { file: 'b.ipynb' }],
            pages: [{ title: 'A', level: 1 }],
          },
        ],
      }),
    );
    expect(outline.pages).toEqual([{ title: 'A', level: 1 }]);
    expect(outline.indexNotebook).toBeUndefined();
  });
});
