// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { load } from 'js-yaml';
import { withoutProjectExports, withTypstPdfExport } from './typstExport.js';

const EXPORT = { format: 'typst', template: '../../typst-plain', output: 'exports/document.pdf' };

function split(markdown: string) {
  const [, frontmatter, body] = markdown.match(/^---\n([\s\S]*?)---\n([\s\S]*)$/) ?? [];
  return { frontmatter: load(frontmatter ?? '') as Record<string, unknown>, body };
}

describe('withTypstPdfExport', () => {
  it('replaces existing exports and keeps the other keys and the body', () => {
    const markdown = [
      '---',
      'title: A paper',
      'exports:',
      '  - format: pdf',
      '    template: lapreprint-typst',
      'abstract: |',
      '  Two lines',
      '  of abstract.',
      '---',
      '',
      '# Introduction',
      '',
      'Text with --- in it.',
      '',
    ].join('\n');
    const { frontmatter, body } = split(withTypstPdfExport(markdown, 'exports/document.pdf'));
    expect(frontmatter).toEqual({
      title: 'A paper',
      abstract: 'Two lines\nof abstract.\n',
      exports: [EXPORT],
    });
    expect(body).toBe('\n# Introduction\n\nText with --- in it.\n');
  });

  it('adds frontmatter to a manuscript that has none', () => {
    const { frontmatter, body } = split(
      withTypstPdfExport('# Title\n\nBody\n', 'exports/document.pdf'),
    );
    expect(frontmatter).toEqual({ exports: [EXPORT] });
    expect(body).toBe('# Title\n\nBody\n');
  });

  it('treats a horizontal rule after the first line as body, not frontmatter', () => {
    const markdown = 'Intro\n---\nmore\n';
    const { body } = split(withTypstPdfExport(markdown, 'exports/document.pdf'));
    expect(body).toBe(markdown);
  });
});

describe('withoutProjectExports', () => {
  it('drops project exports and keeps the rest', () => {
    const config = [
      'version: 1',
      'project:',
      '  title: A paper',
      '  exports:',
      '    - format: pdf',
      '      template: arxiv_two_column',
      'site:',
      '  template: book-theme',
      '',
    ].join('\n');
    expect(load(withoutProjectExports(config))).toEqual({
      version: 1,
      project: { title: 'A paper' },
      site: { template: 'book-theme' },
    });
  });

  it('leaves a config without project exports untouched', () => {
    const config = 'version: 1\nproject:\n  title: A paper # kept comment\n';
    expect(withoutProjectExports(config)).toBe(config);
  });
});
