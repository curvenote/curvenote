// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FilesRow } from '../files.js';
import { FilesTable } from './FilesTable.js';

const figure: FilesRow = {
  path: 'cdn-1/figures/Figure 1.png',
  name: 'Figure 1.png',
  slot: 'figures',
  label: 'Figure 1',
  size: 82_000,
  type: 'image/png',
};

function render(
  uploading: Map<string, number>,
  props: Partial<Parameters<typeof FilesTable>[0]> = {},
) {
  return renderToStaticMarkup(
    <FilesTable
      rows={[figure]}
      options={[{ slot: 'figures', label: 'Figures' }]}
      errors={new Map()}
      labels
      uploading={uploading}
      canTake={() => true}
      added={new Set()}
      onChange={() => {}}
      {...props}
    />,
  );
}

function tagWith(html: string, attribute: string) {
  return html.split('<').find((tag) => tag.includes(attribute)) ?? '';
}

describe('FilesTable', () => {
  it('shows an uploading file with its progress and its guessed slot and label, greyed out', () => {
    const html = render(new Map([[figure.path, 42]]));
    expect(html).toContain('Uploading 42%');
    expect(html).toContain('Figures');
    expect(tagWith(html, 'value="Figure 1"')).toContain('disabled');
    expect(tagWith(html, 'aria-label="Slot for Figure 1.png"')).toContain('disabled');
  });

  it('posts no slot for a file still uploading', () => {
    expect(render(new Map([[figure.path, 42]]))).not.toContain('name="path"');
    expect(render(new Map())).toContain('name="path"');
  });

  it('marks an added file NEW and offers to remove it', () => {
    const html = render(new Map(), { added: new Set([figure.path]), onRemove: () => {} });
    expect(html).toContain('NEW');
    expect(html).toContain('aria-label="Remove Figure 1.png"');
  });

  it('marks no NEW and offers no removal on a file that was already there', () => {
    const html = render(new Map(), { onRemove: () => {} });
    expect(html).not.toContain('NEW');
    expect(html).not.toContain('Remove Figure 1.png');
  });

  it('offers no removal on an added file when nothing can remove it', () => {
    const html = render(new Map(), { added: new Set([figure.path]) });
    expect(html).toContain('NEW');
    expect(html).not.toContain('Remove Figure 1.png');
  });
});
