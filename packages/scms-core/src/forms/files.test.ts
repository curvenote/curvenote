// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { FileMetadataSectionItem } from '../backend/uploads/schema.js';
import {
  checkFilesAnswers,
  fileKind,
  filesRows,
  includedFilesCount,
  labelErrors,
  type FilesField,
} from './files.js';
import { LEAVE_OUT_SLOT, type FilesStepConfig } from './schema.js';

const step: FilesStepConfig = {
  type: 'files',
  title: 'Files',
  certification: 'I confirm these are the files to send to Deposit Site.',
  slots: [
    { slot: 'manuscript', label: 'Manuscript', optional: false, multiple: false },
    { slot: 'figures', label: 'Figures' },
    { slot: 'supplementary', label: 'Supplementary Material' },
  ],
};

function workFile(
  path: string,
  slot: string,
  extra: Partial<FileMetadataSectionItem> = {},
): FileMetadataSectionItem {
  return {
    name: path.split('/').pop() ?? path,
    size: 1,
    type: 'application/octet-stream',
    path,
    md5: path,
    uploadDate: '2026-10-20T10:00:00.000Z',
    slot,
    ...extra,
  };
}

const manuscript = workFile('manuscript/nutrition.docx', 'manuscript', { label: 'Main text' });
const figure = workFile('figures/fig1.png', 'deposit/figures');
const rawData = workFile('data/raw.csv', 'data');
const v3 = [rawData, figure, manuscript];

const valid: FilesField[] = [
  { path: manuscript.path, slot: 'manuscript', label: 'Main text' },
  { path: figure.path, slot: 'figures', label: 'Figure 1' },
  { path: rawData.path, slot: LEAVE_OUT_SLOT, label: '' },
];

function check(rows: FilesField[], certified = true, complete = true) {
  return checkFilesAnswers(step, v3, { rows, certified }, { complete });
}

describe('filesRows', () => {
  it('pre-fills each file from its slot on the work, matching the last part of the slot', () => {
    expect(filesRows(step, v3).map(({ name, slot }) => [name, slot])).toEqual([
      ['nutrition.docx', 'manuscript'],
      ['fig1.png', 'figures'],
      ['raw.csv', undefined],
    ]);
  });

  it('labels a file with its label on the work, else one made from its name', () => {
    const rows = filesRows(step, v3);
    expect(rows.find((row) => row.path === manuscript.path)?.label).toBe('Main text');
    expect(rows.find((row) => row.path === figure.path)?.label).toBe('fig1');
  });

  it("carries each file's size and type, for the table", () => {
    const png = workFile('figures/fig2.png', 'figures', { size: 14_680_064, type: 'image/png' });
    expect(filesRows(step, [png])[0]).toMatchObject({ size: 14_680_064, type: 'image/png' });
  });

  it('prefers what the author saved', () => {
    const saved = {
      certified: false,
      files: { [rawData.path]: { slot: 'supplementary', label: 'Raw data' } },
    };
    expect(filesRows(step, v3, saved).find((row) => row.path === rawData.path)).toMatchObject({
      slot: 'supplementary',
      label: 'Raw data',
    });
  });

  it('leaves a file unassigned when its saved slot is no longer on the step', () => {
    const saved = {
      certified: false,
      files: { [rawData.path]: { slot: 'tables', label: 'S1' } },
    };
    expect(filesRows(step, v3, saved).find((row) => row.path === rawData.path)).toMatchObject({
      slot: undefined,
      label: 'S1',
    });
  });

  it('keeps a file the author left out', () => {
    const saved = {
      certified: false,
      files: { [rawData.path]: { slot: LEAVE_OUT_SLOT, label: '' } },
    };
    const row = filesRows(step, v3, saved).find(({ path }) => path === rawData.path);
    expect(row?.slot).toBe(LEAVE_OUT_SLOT);
  });
});

describe('checkFilesAnswers', () => {
  it('accepts one Manuscript, labelled files and the certification', () => {
    expect(check(valid)).toEqual({
      ok: true,
      answers: {
        certified: true,
        files: {
          [manuscript.path]: { slot: 'manuscript', label: 'Main text' },
          [figure.path]: { slot: 'figures', label: 'Figure 1' },
          [rawData.path]: { slot: LEAVE_OUT_SLOT, label: '' },
        },
      },
    });
  });

  it('refuses two Manuscripts', () => {
    const rows = valid.map((row) =>
      row.path === figure.path ? { ...row, slot: 'manuscript' } : row,
    );
    expect(check(rows)).toEqual({ ok: false, message: 'Choose exactly one Manuscript' });
  });

  it('refuses no Manuscript', () => {
    const rows = valid.map((row) =>
      row.path === manuscript.path ? { ...row, slot: 'supplementary' } : row,
    );
    expect(check(rows)).toEqual({ ok: false, message: 'Choose exactly one Manuscript' });
  });

  it('refuses a file without a slot', () => {
    const rows = valid.map((row) => (row.path === rawData.path ? { ...row, slot: '' } : row));
    expect(check(rows)).toEqual({ ok: false, message: 'Choose a slot for raw.csv' });
  });

  it('refuses a file the form did not post', () => {
    expect(check(valid.filter((row) => row.path !== rawData.path))).toEqual({
      ok: false,
      message: 'Choose a slot for raw.csv',
    });
  });

  it('refuses the same label twice in one slot', () => {
    const second = workFile('figures/fig2.png', 'deposit/figures');
    const rows = [...valid, { path: second.path, slot: 'figures', label: 'Figure 1' }];
    expect(
      checkFilesAnswers(step, [...v3, second], { rows, certified: true }, { complete: true }),
    ).toEqual({ ok: false, message: 'fig1.png: Each label must be unique within this slot.' });
  });

  it('refuses a missing certification', () => {
    expect(check(valid, false)).toEqual({ ok: false, message: 'Confirm the files to continue' });
  });

  it('keeps an unfinished answer when the author leaves', () => {
    const rows = [{ path: rawData.path, slot: '', label: '' }];
    expect(check(rows, false, false)).toEqual({
      ok: true,
      answers: { certified: false, files: { [rawData.path]: { label: '' } } },
    });
  });

  it('refuses a file that is not on the work version, even when the author leaves', () => {
    const rows = [...valid, { path: 'other/secret.pdf', slot: 'figures', label: 'Secret' }];
    expect(check(rows, true, false)).toEqual({
      ok: false,
      message: 'These files are not on this work version',
    });
  });

  it('refuses a manuscript that is not a .docx or .pdf, even when the author leaves', () => {
    const withRole: FilesStepConfig = {
      ...step,
      slots: step.slots.map((slot) =>
        slot.slot === 'manuscript' ? { ...slot, role: 'manuscript' } : slot,
      ),
    };
    const rows = valid.map((row) => {
      if (row.path === manuscript.path) {
        return { ...row, slot: 'supplementary' };
      }
      return row.path === figure.path ? { ...row, slot: 'manuscript' } : row;
    });
    expect(checkFilesAnswers(withRole, v3, { rows, certified: true }, { complete: false })).toEqual(
      { ok: false, message: 'Only a .docx or .pdf file can be the Manuscript' },
    );
    expect(
      checkFilesAnswers(withRole, v3, { rows: valid, certified: true }, { complete: true }).ok,
    ).toBe(true);
  });

  it('refuses a slot the step does not have, even when the author leaves', () => {
    const rows = valid.map((row) => (row.path === figure.path ? { ...row, slot: 'videos' } : row));
    expect(check(rows, true, false)).toEqual({ ok: false, message: 'Unknown slot: videos' });
  });
});

describe('labelErrors', () => {
  const duplicate = 'Each label must be unique within this slot.';

  it('flags every file in a slot that shares a label', () => {
    const rows = [
      { path: 'figures/fig1.png', slot: 'figures', label: 'Figure 1' },
      { path: 'figures/fig2.png', slot: 'figures', label: 'Figure 1' },
    ];
    expect(labelErrors(rows)).toEqual(
      new Map([
        ['figures/fig1.png', duplicate],
        ['figures/fig2.png', duplicate],
      ]),
    );
  });

  it('accepts the same label in two slots', () => {
    const rows = [
      { path: 'figures/fig1.png', slot: 'figures', label: 'Data' },
      { path: 'data/raw.csv', slot: 'supplementary', label: 'Data' },
    ];
    expect(labelErrors(rows)).toEqual(new Map());
  });

  it('skips files left out or without a slot', () => {
    const rows = [
      { path: 'data/raw.csv', slot: LEAVE_OUT_SLOT, label: '' },
      { path: 'data/notes.txt', slot: '', label: '' },
      { path: 'data/more.txt', slot: undefined, label: '' },
    ];
    expect(labelErrors(rows)).toEqual(new Map());
  });

  it('flags an empty label in a slot', () => {
    const rows = [{ path: 'figures/fig1.png', slot: 'figures', label: ' ' }];
    expect(labelErrors(rows).get('figures/fig1.png')).toBe('Label cannot be empty.');
  });
});

describe('fileKind', () => {
  it.each([
    ['image/tiff', 'image'],
    ['video/mp4', 'video'],
    ['text/csv', 'table'],
    ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'table'],
    ['application/pdf', 'file'],
    [undefined, 'file'],
  ])('reads %s as a %s', (type, kind) => {
    expect(fileKind(type)).toBe(kind);
  });
});

describe('includedFilesCount', () => {
  it('counts the files with a slot, leaving out those left out or without one', () => {
    const rows = [{ slot: 'manuscript' }, { slot: 'figures' }, { slot: LEAVE_OUT_SLOT }, {}];
    expect(includedFilesCount(rows)).toBe(2);
  });
});
