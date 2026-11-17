// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FilesRow } from '../files.js';
import { LEAVE_OUT_SLOT, type FilesStepConfig } from '../schema.js';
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

function render(props: Partial<Parameters<typeof FilesStep>[0]> = {}) {
  return renderToStaticMarkup(<FilesStep step={step} rows={rows} certified={false} {...props} />);
}

describe('FilesStep', () => {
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

  it('ends the table with the upload row it is given', () => {
    const html = render({ uploadRow: <button type="button">Upload another file</button> });
    expect(html.indexOf('Upload another file')).toBeGreaterThan(html.indexOf('raw.csv'));
    expect(html.indexOf('Upload another file')).toBeLessThan(
      html.indexOf('I confirm these are the files'),
    );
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

  it('marks a file left out, after the others, when read-only', () => {
    const leftOut = rows.map((row) =>
      row.path === 'data/raw.csv' ? { ...row, slot: LEAVE_OUT_SLOT } : row,
    );
    const html = render({ rows: leftOut, readOnly: true });
    expect(html).toContain('Left out');
    expect(html.indexOf('raw.csv')).toBeGreaterThan(html.indexOf('fig1.png'));
  });
});
