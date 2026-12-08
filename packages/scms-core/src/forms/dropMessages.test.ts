// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { failedMessage, movedMessage, skippedMessage } from './dropMessages.js';
import type { FilesRow } from './files.js';
import { withSlotChosen } from './filesDrop.js';
import { LEAVE_OUT_SLOT, type FilesStepConfig } from './schema.js';

const step: FilesStepConfig = {
  type: 'files',
  title: 'Files',
  certification: 'I confirm these are the files to send to Deposit Site.',
  slots: [
    { slot: 'manuscript', label: 'Manuscript', multiple: false, role: 'manuscript' },
    { slot: 'figures', label: 'Figures', role: 'figure' },
    { slot: 'supplementary', label: 'Supplementary', role: 'supplementary' },
  ],
};

function row(path: string, slot: string | undefined): FilesRow {
  return { path, name: path.split('/').pop() ?? path, slot, label: 'x', size: 1000, type: '' };
}

describe('skippedMessage', () => {
  it('counts the skipped files', () => {
    expect(skippedMessage(1)).toBe('Skipped 1 file already on the work');
    expect(skippedMessage(3)).toBe('Skipped 3 files already on the work');
  });
});

describe('failedMessage', () => {
  const rows = [
    row('cdn-1/supplementary/Table S1.xlsx', 'supplementary'),
    row('cdn-1/figures/fig1.png', 'figures'),
  ];

  it('names the file that failed and asks for another drop', () => {
    expect(failedMessage(rows, { 'cdn-1/supplementary/Table S1.xlsx': 'Upload failed' })).toBe(
      "Table S1.xlsx didn't upload: Upload failed. Drop it again to retry.",
    );
  });

  it('counts the other files that failed with it', () => {
    const failed = {
      'cdn-1/supplementary/Table S1.xlsx': 'Upload failed',
      'cdn-1/figures/fig1.png': 'Upload failed',
    };
    expect(failedMessage(rows, failed)).toBe(
      "Table S1.xlsx and 1 more didn't upload: Upload failed. Drop them again to retry.",
    );
  });
});

describe('movedMessage', () => {
  const before = [
    row('cdn-1/manuscript/old.pdf', 'manuscript'),
    row('cdn-1/supplementary/new.docx', 'supplementary'),
  ];
  const chosen = { ...before[1], slot: 'manuscript' };

  it('names the file another file pushed out of its slot, and where it went', () => {
    const after = withSlotChosen(step, before, chosen);
    expect(movedMessage(step, { before, after, chosen })).toBe('old.pdf moved to Supplementary');
  });

  it('says a pushed-out file is now not sent', () => {
    const after = [{ ...before[0], slot: LEAVE_OUT_SLOT }, chosen];
    expect(movedMessage(step, { before, after, chosen })).toBe("old.pdf won't be sent");
  });

  it('says nothing when only the chosen file changed', () => {
    const figures = { ...before[1], slot: 'figures' };
    const after = withSlotChosen(step, before, figures);
    expect(movedMessage(step, { before, after, chosen: figures })).toBeUndefined();
  });
});
