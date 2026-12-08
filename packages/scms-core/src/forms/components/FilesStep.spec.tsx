// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FilesRow } from '../files.js';
import { LEAVE_OUT_SLOT, type FilesStepConfig } from '../schema.js';
import type * as FilesDrop from './useFilesDrop.js';

const inFlight = vi.hoisted(() => ({ batches: [] as { id: number; slot: string; files: [] }[] }));

vi.mock('./useFilesDrop.js', async (importOriginal) => {
  const actual = await importOriginal<typeof FilesDrop>();
  return {
    useFilesDrop: (...args: Parameters<typeof actual.useFilesDrop>) => {
      const drop = actual.useFilesDrop(...args);
      return { ...drop, batches: [...drop.batches, ...inFlight.batches] };
    },
  };
});
vi.mock('react-router', () => ({
  useFetcher: () => ({ state: 'idle', data: undefined, submit: () => {} }),
}));

import { FilesStep } from './FilesStep.js';

const step: FilesStepConfig = {
  type: 'files',
  title: 'Files',
  certification: 'I confirm these are the files to send to Deposit Site.',
  slots: [
    { slot: 'manuscript', label: 'Manuscript', optional: false, multiple: false },
    { slot: 'figures', label: 'Figures' },
  ],
};

const rows: FilesRow[] = [
  {
    path: 'manuscript/nutrition.docx',
    name: 'nutrition.docx',
    slot: 'manuscript',
    label: 'Main text',
  },
  {
    path: 'figures/fig1.png',
    name: 'fig1.png',
    slot: 'figures',
    label: 'Figure 1',
    size: 14_680_064,
    type: 'image/png',
  },
  { path: 'data/raw.csv', name: 'raw.csv', slot: undefined, label: 'raw' },
];

const upload = { cdnKey: 'cdn-1', slots: ['manuscript'], otherSlot: 'other', uploaded: [] };

function render(props: Partial<Parameters<typeof FilesStep>[0]> = {}) {
  return renderToStaticMarkup(
    <FilesStep step={step} rows={rows} addedPaths={[]} certified={false} {...props} />,
  );
}

type Props = Parameters<typeof FilesStep>[0];

class NoResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

async function certifiedAfter(first: Partial<Props>, then: Partial<Props>): Promise<boolean> {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', NoResizeObserver);
  const form = document.createElement('form');
  document.body.append(form);
  const root = createRoot(form);
  try {
    await act(async () =>
      root.render(<FilesStep step={step} rows={rows} addedPaths={[]} certified {...first} />),
    );
    await act(async () =>
      root.render(<FilesStep step={step} rows={rows} addedPaths={[]} certified {...then} />),
    );
    return new FormData(form).get('certified') === 'on';
  } finally {
    act(() => root.unmount());
    form.remove();
    vi.unstubAllGlobals();
  }
}

describe('FilesStep', () => {
  afterEach(() => {
    inFlight.batches = [];
  });

  it('draws the files table and the confirmation on white panels', () => {
    const panels = render().match(/class="[^"]*rounded-md border[^"]*bg-background/g) ?? [];
    expect(panels).toHaveLength(2);
  });

  it('posts every file with its slot and label, in row order', () => {
    const html = render();
    expect(html.match(/name="path" value="([^"]*)"/g)).toEqual([
      'name="path" value="manuscript/nutrition.docx"',
      'name="path" value="figures/fig1.png"',
      'name="path" value="data/raw.csv"',
    ]);
    expect(html.match(/name="slot" value="([^"]*)"/g)).toEqual([
      'name="slot" value="manuscript"',
      'name="slot" value="figures"',
      'name="slot" value=""',
    ]);
  });

  it('asks for a slot where the work gave none', () => {
    expect(render()).toContain('Choose a slot');
  });

  it("shows each file's size", () => {
    expect(render()).toContain('14 MB');
  });

  it('offers one drop zone and a folder picker while no file is there', () => {
    const html = render({ rows: [], upload });
    expect(html).toContain('Drop the article&#x27;s files or a whole folder here');
    expect(html).toMatch(/<input[^>]*webkitdirectory/);
  });

  it('shrinks the drop zone to one line with only a file picker once files are listed', () => {
    const html = render({ upload });
    expect(html).toContain('Drop more files or a folder');
    expect(html).toContain('Choose files');
    expect(html).not.toContain('Drop the article');
    expect(html).not.toMatch(/webkitdirectory/);
  });

  it('shows no files table until a file is there', () => {
    expect(render({ rows: [] })).not.toContain('>Slot<');
    expect(render()).toContain('>Slot<');
  });

  it('offers no drop zone when the files cannot change', () => {
    expect(render()).not.toContain('Drop the article');
  });

  it('shows the certification', () => {
    expect(render()).toContain('I confirm these are the files to send to Deposit Site.');
  });

  it('posts the certification only once it is checked', () => {
    expect(render()).not.toContain('name="certified"');
    expect(render({ certified: true })).toContain('name="certified" value="on"');
  });

  it('says when two files in a slot share a label', () => {
    const twin = { path: 'figures/fig2.png', name: 'fig2.png', slot: 'figures', label: 'Figure 1' };
    expect(render({ rows: [...rows, twin] })).toContain(
      'Each label must be unique within this slot.',
    );
  });

  it('posts an empty label for a file left out', () => {
    const leftOut = rows.map((row) =>
      row.path === 'data/raw.csv' ? { ...row, slot: LEAVE_OUT_SLOT } : row,
    );
    expect(render({ rows: leftOut })).toMatch(/<input type="hidden" name="label" value=""/);
  });

  it('hides the label column when the step has no labels, and still posts each label', () => {
    const html = render({ step: { ...step, labels: false } });
    expect(html).not.toContain('>Label<');
    expect(html).not.toContain('aria-label="Label for');
    expect(html).not.toContain('Labels should match');
    expect(html).toContain('<input type="hidden" name="label" value="Figure 1"/>');
  });

  it('says a file marked Do not send is not sent', () => {
    const notSent = rows.map((row) =>
      row.path === 'data/raw.csv' ? { ...row, slot: LEAVE_OUT_SLOT } : row,
    );
    expect(render({ rows: notSent })).toContain('Not sent');
  });

  it('shows each file with its slot and label, in slot order, without inputs, when read-only', () => {
    const html = render({ readOnly: true, certified: true });
    const order = [
      'nutrition.docx',
      'Manuscript · Main text',
      'fig1.png',
      'Figures · Figure 1',
    ].map((text) => html.indexOf(text));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).not.toContain('<input');
  });

  it('lists the files as lines, without tiles, when read-only', () => {
    expect(render({ readOnly: true, certified: true })).not.toContain('h-20');
  });

  it('marks a file not sent, after the others, when read-only', () => {
    const leftOut = rows.map((row) =>
      row.path === 'data/raw.csv' ? { ...row, slot: LEAVE_OUT_SLOT } : row,
    );
    const html = render({ rows: leftOut, readOnly: true });
    expect(html).toContain('Not sent');
    expect(html.indexOf('raw.csv')).toBeGreaterThan(html.indexOf('fig1.png'));
  });

  it('shows the note instead of the drop zone when the files cannot be added', () => {
    const html = render({ upload, uploadNote: 'Files cannot be added to this version.' });
    expect(html).toContain('Files cannot be added to this version.');
    expect(html).not.toContain('Drop more files');
    expect(html).not.toContain('Choose files');
  });

  it('offers to remove an added file only while files can be uploaded', () => {
    const added = { addedPaths: ['figures/fig1.png'] };
    expect(render({ ...added, upload })).toContain('aria-label="Remove fig1.png"');
    expect(render(added)).not.toContain('Remove fig1.png');
    expect(render({ ...added, upload })).not.toContain('Remove nutrition.docx');
  });

  it('offers no remove while another upload is still in flight', () => {
    inFlight.batches = [{ id: 0, slot: 'figures', files: [] }];
    const html = render({ addedPaths: ['figures/fig1.png'], upload });
    expect(html).toContain('name="uploading" value="on"');
    expect(html).not.toContain('Remove fig1.png');
  });

  describe('the confirmation', () => {
    const withAdded = { addedPaths: ['figures/fig1.png'] };

    it('is unticked when the first added file shows up', async () => {
      expect(await certifiedAfter({ upload }, { ...withAdded, upload })).toBe(false);
    });

    it('stays ticked when the files were already added before', async () => {
      const added = { ...withAdded, upload };
      expect(await certifiedAfter(added, added)).toBe(true);
    });

    it('stays ticked when the files list changes without an added file', async () => {
      expect(await certifiedAfter({ upload }, { rows: rows.slice(0, 2), upload })).toBe(true);
    });
  });
});
