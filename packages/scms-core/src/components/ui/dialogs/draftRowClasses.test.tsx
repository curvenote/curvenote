// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button } from '../button.js';
import { DRAFT_ROW_COLUMNS, DRAFT_TITLE_CLASSES } from './draftRowClasses.js';

function classesOf(html: string): string[] {
  const match = html.match(/class="([^"]*)"/);
  return match ? match[1].split(/\s+/) : [];
}

describe('the resume dialog draft title', () => {
  const classes = classesOf(
    renderToStaticMarkup(
      <Button variant="link" className={DRAFT_TITLE_CLASSES}>
        The cryo-EM structure of ASK1 reveals an asymmetric architecture allosterically modulated
      </Button>,
    ),
  );

  it('wraps rather than staying on one line', () => {
    expect(classes).toContain('whitespace-normal');
    expect(classes).not.toContain('whitespace-nowrap');
    expect(classes).not.toContain('truncate');
  });

  it('shrinks to its column, breaking a word only when it is wider than the column', () => {
    expect(classes).toContain('shrink');
    expect(classes).not.toContain('shrink-0');
    expect(classes).toContain('min-w-0');
    expect(classes).toContain('wrap-anywhere');
  });

  it('has no padding, so it lines up with the column header', () => {
    expect(classes).toContain('px-0');
  });
});

describe('the resume dialog rows', () => {
  it('align to the top, so dates and menus sit beside the first line of a long title', () => {
    expect(DRAFT_ROW_COLUMNS.split(' ')).toContain('items-start');
    expect(DRAFT_ROW_COLUMNS.split(' ')).not.toContain('items-center');
  });
});
