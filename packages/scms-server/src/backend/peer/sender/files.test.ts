// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import type { WorkFile } from '@curvenote/scms-core/server';
import { answeredFiles } from './files.js';

function workFile(path: string, name: string): WorkFile {
  return { path, name, slot: 'files', label: name };
}

const manuscript = workFile('key/files/paper.docx', 'paper.docx');
const figure = workFile('key/files/figure.png', 'figure.png');
const notes = workFile('key/files/notes.txt', 'notes.txt');

describe('answeredFiles', () => {
  test('each file takes the slot and label its answer gives, and left-out files are dropped', () => {
    const answers = {
      certified: true,
      files: {
        [manuscript.path]: { slot: 'manuscript', label: 'Main text' },
        [figure.path]: { slot: 'leave-out', label: 'Figure 1' },
      },
    };
    const files = answeredFiles([manuscript, figure], answers);
    expect(files).toEqual([
      { path: manuscript.path, name: 'paper.docx', slot: 'manuscript', label: 'Main text' },
    ]);
  });

  test('a file without an answer or without a slot is not sent', () => {
    const answers = { certified: true, files: { [figure.path]: { label: 'Figure 1' } } };
    expect(answeredFiles([figure, notes], answers)).toEqual([]);
  });

  test('a version with no files answers sends no files', () => {
    expect(answeredFiles([manuscript], undefined)).toEqual([]);
  });
});
