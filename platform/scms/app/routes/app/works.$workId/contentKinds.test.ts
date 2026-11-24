/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { exportKind, fileKind, getWorkVersionContentKinds } from './contentKinds';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function file(name: string, type: string, slot = 'manuscript') {
  return { name, type, slot, path: `uploads/${name}`, size: 1, md5: 'x', uploadDate: 'd' };
}

const stored = { cdn: 'https://prv.curvenote.com/', cdn_key: 'abc.123' };

describe('getWorkVersionContentKinds', () => {
  it('shows a web package once when the version contains MyST', () => {
    expect(getWorkVersionContentKinds({ ...stored, contains: ['myst'], metadata: {} })).toEqual([
      { kind: 'myst', count: 1 },
    ]);
    expect(getWorkVersionContentKinds({ ...stored, contains: null, metadata: null })).toEqual([
      { kind: 'myst', count: 1 },
    ]);
  });

  it('shows no web package for a version that was never stored', () => {
    expect(getWorkVersionContentKinds({ contains: ['myst'], metadata: null })).toEqual([]);
  });

  it('groups uploaded files by kind, one entry per kind with a count', () => {
    const metadata = {
      files: {
        a: file('paper.docx', DOCX),
        b: file('paper.pdf', 'application/pdf'),
        c: file('fig1.png', 'image/png', 'figures'),
        d: file('fig2.tiff', 'image/tiff', 'figures'),
        e: file('fig3.jpg', 'image/jpeg', 'figures'),
        f: file('data.xlsx', 'application/vnd.ms-excel', 'supplementary'),
        g: file('analysis.ipynb', 'application/json', 'supplementary'),
        h: file('movie.mp4', 'video/mp4', 'videos'),
        j: file('code.zip', 'application/zip', 'supplementary'),
        k: file('notes.txt', 'text/plain', 'other'),
      },
    };
    expect(getWorkVersionContentKinds({ contains: ['files'], metadata })).toEqual([
      { kind: 'pdf', count: 1 },
      { kind: 'docx', count: 1 },
      { kind: 'image', count: 3 },
      { kind: 'video', count: 1 },
      { kind: 'spreadsheet', count: 1 },
      { kind: 'notebook', count: 1 },
      { kind: 'zip', count: 1 },
      { kind: 'other', count: 1 },
    ]);
  });

  it('lists a MyST package before its uploaded files', () => {
    const metadata = { files: { a: file('paper.pdf', 'application/pdf') } };
    expect(
      getWorkVersionContentKinds({ ...stored, contains: ['files', 'myst'], metadata }),
    ).toEqual([
      { kind: 'myst', count: 1 },
      { kind: 'pdf', count: 1 },
    ]);
  });

  it('ignores malformed file entries', () => {
    expect(
      getWorkVersionContentKinds({ contains: ['files'], metadata: { files: ['not-a-record'] } }),
    ).toEqual([]);
    expect(
      getWorkVersionContentKinds({ contains: ['files'], metadata: { files: { a: null, b: 'x' } } }),
    ).toEqual([]);
  });
});

describe('fileKind', () => {
  it('falls back to the file extension when the MIME type is missing or generic', () => {
    expect(fileKind(file('paper.PDF', 'application/octet-stream'))).toBe('pdf');
    expect(fileKind(file('paper.docx', ''))).toBe('docx');
    expect(fileKind(file('table.csv', ''))).toBe('spreadsheet');
    expect(fileKind(file('run.ipynb', ''))).toBe('notebook');
    expect(fileKind(file('archive.zip', 'application/octet-stream'))).toBe('zip');
    expect(fileKind(file('clip.MOV', ''))).toBe('video');
    expect(fileKind({ name: 'fig.png' })).toBe('image');
    expect(fileKind(file('fig.JPG', 'application/octet-stream'))).toBe('image');
    expect(fileKind(file('notes.txt', 'text/plain'))).toBe('other');
  });
});

describe('exportKind', () => {
  it('goes by the export format where it decides the kind', () => {
    expect(exportKind({ filename: 'article.meca', format: 'meca' })).toBe('zip');
    expect(exportKind({ filename: 'article-meca.zip', format: 'meca' })).toBe('zip');
    expect(exportKind({ filename: 'paper', format: 'pdf' })).toBe('pdf');
    expect(exportKind({ filename: 'paper', format: 'docx' })).toBe('docx');
  });

  it('goes by the file name for other formats, or none', () => {
    expect(exportKind({ filename: 'paper.pdf', format: 'typst' })).toBe('pdf');
    expect(exportKind({ filename: 'paper.tex', format: 'tex' })).toBe('other');
    expect(exportKind({ filename: 'figure.png' })).toBe('image');
  });
});
