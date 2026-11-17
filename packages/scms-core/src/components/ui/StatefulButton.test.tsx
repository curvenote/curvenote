// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { StatefulButton } from './StatefulButton.js';

describe('StatefulButton', () => {
  it('lays out a busy label and its icon in one row, as the button does', () => {
    const html = renderToStaticMarkup(
      <StatefulButton busy>
        Next: Authors
        <svg data-icon="arrow" />
      </StatefulButton>,
    );
    expect(html).toMatch(
      /<span class="inline-flex items-center gap-1">Next: Authors<svg data-icon="arrow"><\/svg><\/span>/,
    );
  });

  it('keeps the busy label dimmed under an overlaid spinner', () => {
    const html = renderToStaticMarkup(
      <StatefulButton busy overlayBusy>
        Save
      </StatefulButton>,
    );
    expect(html).toContain('<span class="inline-flex items-center gap-1 opacity-40">Save</span>');
  });
});
