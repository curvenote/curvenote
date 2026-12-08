// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { FilesRow } from './files.js';
import {
  mergeRows,
  planDrop,
  slotTaker,
  withoutRow,
  withSlotChosen,
  type DropTarget,
} from './filesDrop.js';
import { LEAVE_OUT_SLOT, type FilesStepConfig } from './schema.js';

const step: FilesStepConfig = {
  type: 'files',
  title: 'Files',
  certification: 'I confirm these are the files to send to Deposit Site.',
  slots: [
    {
      slot: 'manuscript',
      label: 'Manuscript',
      optional: false,
      multiple: false,
      role: 'manuscript',
    },
    { slot: 'figures', label: 'Figures', role: 'figure' },
    { slot: 'supplementary', label: 'Supplementary', role: 'supplementary' },
  ],
};

const target: DropTarget = {
  cdnKey: 'cdn-1',
  slots: ['manuscript', 'figures', 'supplementary', 'other'],
  otherSlot: 'other',
  uploaded: [],
};

function dropped(name: string, md5 = name, type = '', size = 1000) {
  return { file: { name: name.split('/').pop() ?? name, type, size }, name, md5 };
}

function row(path: string, slot: string | undefined, label = 'x'): FilesRow {
  return { path, name: path.split('/').pop() ?? path, slot, label, size: 1000, type: '' };
}

describe('planDrop', () => {
  it('guesses each file a slot and uploads it there, a left-out file to the other slot', () => {
    const plan = planDrop(step, {
      current: [],
      dropped: [dropped('nutrition.docx'), dropped('figures/fig1.png'), dropped('main.log')],
      target,
    });
    expect(plan.rows.map(({ path, slot }) => [path, slot])).toEqual([
      ['cdn-1/manuscript/nutrition.docx', 'manuscript'],
      ['cdn-1/figures/fig1.png', 'figures'],
      ['cdn-1/other/main.log', LEAVE_OUT_SLOT],
    ]);
    expect(plan.batches.map(({ slot, files }) => [slot, files.map(({ path }) => path)])).toEqual([
      ['manuscript', ['cdn-1/manuscript/nutrition.docx']],
      ['figures', ['cdn-1/figures/fig1.png']],
      ['other', ['cdn-1/other/main.log']],
    ]);
  });

  it('labels each file from its name, unique in its slot, and leaves a left-out file unlabelled', () => {
    const plan = planDrop(step, {
      current: [row('cdn-1/figures/fig-1.png', 'figures', 'fig1')],
      dropped: [dropped('fig1.png'), dropped('main.log')],
      target,
    });
    expect(plan.rows.map(({ label }) => label)).toEqual(['fig1', 'fig11', '']);
  });

  it('keeps the rows already there, as the author placed them', () => {
    const placed = row('cdn-1/other/methods.pdf', 'figures');
    const plan = planDrop(step, { current: [placed], dropped: [dropped('fig2.png')], target });
    expect(plan.rows[0]).toBe(placed);
  });

  it('guesses no second manuscript while the list shows one', () => {
    const plan = planDrop(step, {
      current: [row('cdn-1/other/body.pdf', 'manuscript')],
      dropped: [dropped('manuscript.docx')],
      target,
    });
    expect(plan.rows[1].slot).toBe('supplementary');
  });

  it('guesses a manuscript again once the author moved the uploaded one out, before saving', () => {
    const plan = planDrop(step, {
      current: [row('cdn-1/manuscript/body.pdf', 'supplementary')],
      dropped: [dropped('manuscript.docx')],
      target: {
        ...target,
        uploaded: [{ path: 'cdn-1/manuscript/body.pdf', name: 'body.pdf', slot: 'manuscript' }],
      },
    });
    expect(plan.rows[1].slot).toBe('manuscript');
  });

  it('skips a file already uploaded, by content or by place', () => {
    const plan = planDrop(step, {
      current: [row('cdn-1/figures/fig1.png', 'figures')],
      dropped: [dropped('fig1.png'), dropped('copy.png', 'abc'), dropped('fig2.png')],
      target: {
        ...target,
        uploaded: [{ path: 'cdn-1/x/old.png', name: 'old.png', slot: 'figures', md5: 'abc' }],
      },
    });
    expect(plan.rows.map(({ path }) => path)).toEqual([
      'cdn-1/figures/fig1.png',
      'cdn-1/figures/fig2.png',
    ]);
    expect(plan.skipped).toBe(2);
  });

  it('skips a file whose name is already on the work, in any slot', () => {
    const plan = planDrop(step, {
      current: [],
      dropped: [dropped('nutrition.docx'), dropped('fig1.png')],
      target: {
        ...target,
        uploaded: [{ path: 'cdn-1/other/nutrition.docx', name: 'nutrition.docx', slot: 'other' }],
      },
    });
    expect(plan.rows.map(({ name }) => name)).toEqual(['fig1.png']);
    expect(plan.skipped).toBe(1);
  });

  it('numbers a file whose name another folder in the same drop already used', () => {
    const plan = planDrop(step, {
      current: [],
      dropped: [dropped('a/fig1.png', 'aaa'), dropped('b/fig1.png', 'bbb')],
      target,
    });
    expect(plan.rows.map(({ path, name }) => [path, name])).toEqual([
      ['cdn-1/figures/fig1.png', 'fig1.png'],
      ['cdn-1/figures/fig1 (1).png', 'fig1 (1).png'],
    ]);
    expect(plan.skipped).toBe(0);
  });

  it('numbers a file whose name the same drop already used in another slot', () => {
    const plan = planDrop(step, {
      current: [],
      dropped: [dropped('v1/manuscript.docx', 'aaa'), dropped('v2/manuscript.docx', 'bbb')],
      target,
    });
    expect(plan.rows.map(({ path, name }) => [path, name])).toEqual([
      ['cdn-1/manuscript/manuscript.docx', 'manuscript.docx'],
      ['cdn-1/supplementary/manuscript (1).docx', 'manuscript (1).docx'],
    ]);
  });

  it('uploads a file with the type its extension stands for when the browser gives none', () => {
    const plan = planDrop(step, { current: [], dropped: [dropped('nutrition.docx')], target });
    const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    expect(plan.rows[0].type).toBe(docx);
    expect(plan.batches[0].files[0].type).toBe(docx);
  });

  it('uploads to the other slot a file whose guessed slot takes no uploads', () => {
    const plan = planDrop(step, {
      current: [],
      dropped: [dropped('fig1.png')],
      target: { ...target, slots: ['manuscript', 'other'] },
    });
    expect(plan.rows[0]).toMatchObject({ path: 'cdn-1/other/fig1.png', slot: 'figures' });
  });
});

describe('mergeRows', () => {
  it('keeps every row shown and adds the ones it did not have', () => {
    const shown = [row('a.docx', 'manuscript'), row('b.png', LEAVE_OUT_SLOT)];
    const server = [row('b.png', undefined), row('c.csv', 'supplementary')];
    expect(mergeRows(shown, server)).toEqual([...shown, server[1]]);
  });

  it('gives back the same rows when the server has nothing new, so the step keeps its state', () => {
    const shown = [row('a.docx', 'manuscript')];
    expect(mergeRows(shown, [row('a.docx', undefined)])).toBe(shown);
  });
});

describe('withSlotChosen', () => {
  const rows = [
    row('cdn-1/manuscript/old.pdf', 'manuscript'),
    row('cdn-1/supplementary/new.docx', 'supplementary'),
  ];

  it('labels a file from its name when it is sent again after Do not send', () => {
    const notSent = [row('cdn-1/other/main.log', LEAVE_OUT_SLOT, '')];
    const [moved] = withSlotChosen(step, notSent, { ...notSent[0], slot: 'supplementary' });
    expect(moved.label).toBe('main');
  });

  it('gives a moved file a label no other file in its new slot has', () => {
    const twins = [
      row('cdn-1/figures/a.png', 'figures', 'Figure 1'),
      row('cdn-1/supplementary/b.png', 'supplementary', 'Figure 1'),
    ];
    const changed = withSlotChosen(step, twins, { ...twins[1], slot: 'figures' });
    expect(changed.map(({ label }) => label)).toEqual(['Figure 1', 'b']);
  });

  it('keeps the label the author typed, even an empty one', () => {
    const [typed] = withSlotChosen(step, rows, { ...rows[0], label: '' });
    expect(typed.label).toBe('');
  });

  it('moves the file that had a one-file slot to its guess without it', () => {
    const changed = withSlotChosen(step, rows, { ...rows[1], slot: 'manuscript' });
    expect(changed.map(({ slot }) => slot)).toEqual(['supplementary', 'manuscript']);
  });

  it('changes only the row when its slot takes many files', () => {
    const changed = withSlotChosen(step, rows, { ...rows[1], slot: 'figures' });
    expect(changed.map(({ slot }) => slot)).toEqual(['manuscript', 'figures']);
  });
});

describe('slotTaker', () => {
  const canTake = slotTaker(step);

  it('lets only a .docx or .pdf be the manuscript', () => {
    expect(canTake(row('cdn-1/x/body.docx', undefined), 'manuscript')).toBe(true);
    expect(canTake(row('cdn-1/x/fig1.png', undefined), 'manuscript')).toBe(false);
  });

  it('lets any file go to any other slot', () => {
    expect(canTake(row('cdn-1/x/fig1.png', undefined), 'supplementary')).toBe(true);
  });
});

describe('withoutRow', () => {
  it('drops the row so the same file can be dropped again', () => {
    const fig = row('cdn-1/figures/fig1.png', 'figures');
    const keep = row('cdn-1/manuscript/a.docx', 'manuscript');
    const drop = { dropped: [dropped('figures/fig1.png')], target };
    expect(planDrop(step, { current: [keep, fig], ...drop }).batches).toEqual([]);
    const rest = withoutRow([keep, fig], fig.path);
    expect(rest).toEqual([keep]);
    expect(planDrop(step, { current: rest, ...drop }).batches).toHaveLength(1);
  });
});
