// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { droppedFiles, type PickedFile } from './droppedFiles.js';

function dropped(relativePath: string): PickedFile {
  return { name: relativePath.split('/').pop() ?? '', relativePath, webkitRelativePath: '' };
}

function chosenInFolder(webkitRelativePath: string): PickedFile {
  return { name: webkitRelativePath.split('/').pop() ?? '', webkitRelativePath };
}

function namesOf(files: PickedFile[]): string[] {
  return droppedFiles(files).map(({ name }) => name);
}

describe('droppedFiles', () => {
  it('names each file by its path inside the one folder dropped', () => {
    const files = [
      '/smith-2026/main.docx',
      '/smith-2026/figures/fig1.png',
      '/smith-2026/supplementary/fig1.png',
    ].map(dropped);
    expect(namesOf(files)).toEqual(['main.docx', 'figures/fig1.png', 'supplementary/fig1.png']);
  });

  it('keeps each folder name when several things are dropped together', () => {
    const files = ['/figures/fig1.png', '/tables/t1.csv', '/main.docx'].map(dropped);
    expect(namesOf(files)).toEqual(['figures/fig1.png', 'tables/t1.csv', 'main.docx']);
  });

  it('names files chosen one by one by their own name', () => {
    expect(namesOf([dropped('./main.docx'), dropped('./fig1.png')])).toEqual([
      'main.docx',
      'fig1.png',
    ]);
  });

  it('reads a folder chosen from the picker the same way as a dropped one', () => {
    const files = ['smith-2026/main.docx', 'smith-2026/figures/fig1.png'].map(chosenInFolder);
    expect(namesOf(files)).toEqual(['main.docx', 'figures/fig1.png']);
  });

  it('skips system files and anything inside a generated folder', () => {
    const files = [
      '/smith-2026/main.docx',
      '/smith-2026/.DS_Store',
      '/smith-2026/~$main.docx',
      '/smith-2026/__MACOSX/fig1.png',
      '/smith-2026/_build/main.pdf',
      '/smith-2026/figures/Thumbs.db',
    ].map(dropped);
    expect(namesOf(files)).toEqual(['main.docx']);
  });

  it('skips a numbered copy of a file that is also there', () => {
    const files = ['./fig1.png', './fig1 (1).png', './fig2 (1).png'].map(dropped);
    expect(namesOf(files)).toEqual(['fig1.png', 'fig2 (1).png']);
  });

  it('keeps the file itself, to upload', () => {
    const file = dropped('./main.docx');
    expect(droppedFiles([file])[0].file).toBe(file);
  });
});
