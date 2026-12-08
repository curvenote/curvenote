// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { RoleFile } from './fileFormats.js';
import { guessFileRoles, slotOfRole } from './fileRoles.js';
import { LEAVE_OUT_SLOT, type FilesStepConfig } from './schema.js';

function file(name: string, type = '', size = 1000): RoleFile {
  return { name, type, size };
}

function rolesOf(files: RoleFile[], manuscriptTaken = false) {
  return guessFileRoles(files, { manuscriptTaken });
}

describe('guessFileRoles', () => {
  it('takes the document whose name says manuscript over a larger one', () => {
    const files = [
      file('cover-letter.pdf', 'application/pdf', 900),
      file('manuscript.docx', '', 500),
    ];
    expect(rolesOf(files)).toEqual(['supplementary', 'manuscript']);
  });

  it('takes the largest document when no name says manuscript', () => {
    const files = [file('a.pdf', 'application/pdf', 100), file('b.pdf', 'application/pdf', 300)];
    expect(rolesOf(files)).toEqual(['supplementary', 'manuscript']);
  });

  it('only takes a .docx or .pdf for the manuscript', () => {
    expect(
      rolesOf([file('main.tex', '', 9000), file('notes.md'), file('body.pdf', '', 10)]),
    ).toEqual(['supplementary', 'supplementary', 'manuscript']);
  });

  it('finds no manuscript among documents that cannot be one', () => {
    expect(rolesOf([file('main.tex'), file('fig1.png'), file('data.csv')])).toEqual([
      'supplementary',
      'figure',
      'supplementary',
    ]);
  });

  it('guesses no manuscript when the draft already has one', () => {
    expect(rolesOf([file('manuscript.docx'), file('fig1.png')], true)).toEqual([
      'supplementary',
      'figure',
    ]);
  });

  it('marks files named supplementary as such, figures included', () => {
    const files = [
      file('paper.pdf'),
      file('Figure S1.png'),
      file('appendix.pdf'),
      file('fig_s2.tif'),
    ];
    expect(rolesOf(files)).toEqual([
      'manuscript',
      'supplementary',
      'supplementary',
      'supplementary',
    ]);
  });

  it('reads the folder a file was dropped in', () => {
    expect(rolesOf([file('figures/fig1.png'), file('supplementary/fig1.png')])).toEqual([
      'figure',
      'supplementary',
    ]);
  });

  it('still finds one manuscript when every document is named supplementary', () => {
    expect(rolesOf([file('supplement.pdf', '', 10), file('SI.pdf', '', 20)])).toEqual([
      'supplementary',
      'manuscript',
    ]);
  });

  it('takes a PDF named as a figure for a figure, never the manuscript', () => {
    const files = [file('ArticleBody.docx', '', 300), file('Fig.3_colorblind.pdf', '', 9000)];
    expect(rolesOf(files)).toEqual(['manuscript', 'figure']);
  });

  it('keeps a PDF named as the manuscript the manuscript, figures and all', () => {
    const files = [file('manuscript_with_figures.pdf', '', 300), file('cover.docx', '', 900)];
    expect(rolesOf(files)).toEqual(['manuscript', 'supplementary']);
  });

  it('reads words glued in camel case or to a number', () => {
    const files = [
      file('abc8754_MainText.docx', '', 300),
      file('SIGuide.docx', '', 900),
      file('EDFig1.pdf', '', 900),
    ];
    expect(rolesOf(files)).toEqual(['manuscript', 'supplementary', 'figure']);
  });

  it('reads the kind from the extension when the browser gives a type it does not know', () => {
    expect(rolesOf([file('main.docx'), file('Fig1.ai', 'application/illustrator')])).toEqual([
      'manuscript',
      'figure',
    ]);
  });

  it('calls files that are not part of an article other', () => {
    expect(rolesOf([file('main.aux'), file('build.log')])).toEqual(['other', 'other']);
  });
});

describe('slotOfRole', () => {
  const step: FilesStepConfig = {
    type: 'files',
    title: 'Files',
    certification: 'I confirm these are the files to send to Deposit Site.',
    slots: [
      { slot: 'main', label: 'Main text', role: 'manuscript' },
      { slot: 'images', label: 'Images', role: 'figure' },
      { slot: 'notes', label: 'Notes' },
    ],
  };

  it('picks the slot the template gives the role', () => {
    expect(slotOfRole(step, 'manuscript')).toBe('main');
    expect(slotOfRole(step, 'figure')).toBe('images');
  });

  it('leaves out a file that is not part of an article', () => {
    expect(slotOfRole(step, 'other')).toBe(LEAVE_OUT_SLOT);
  });

  it('gives no slot when the template has none for the role', () => {
    expect(slotOfRole(step, 'supplementary')).toBeUndefined();
  });
});
