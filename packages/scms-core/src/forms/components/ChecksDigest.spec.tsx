// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type { ChecksRow } from '../checks.js';
import { ChecksDigest } from './ChecksDigest.js';

const found = (id: string, label: string): ChecksRow => ({ id, label, value: label, issues: [] });
const missing = (id: string, label: string): ChecksRow => ({
  id,
  label,
  value: '',
  issues: [{ message: `No ${label}` }],
});

function render(rows: ChecksRow[]) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <ChecksDigest rows={rows} integrity={<p>Integrity</p>} fixHref="/draft?step=3" />
    </MemoryRouter>,
  );
}

describe('ChecksDigest', () => {
  const rows = [
    found('title', 'Title'),
    found('authors', 'Authors'),
    missing('abstract', 'Abstract'),
    missing('license', 'License'),
  ];

  it('lists what is missing, with a link to fix it in Checks', () => {
    const html = render(rows);
    expect(html).toContain('2 missing from your paper: Abstract, License');
    expect(html).toMatch(/<a [^>]*href="\/draft\?step=3"[^>]*>Fix in Checks<\/a>/);
  });

  it('lists what was found in the work', () => {
    expect(render(rows)).toContain('2 found in your work: Title, Authors');
  });

  it('says only what was found when nothing is missing', () => {
    const html = render(rows.slice(0, 2));
    expect(html).not.toContain('missing');
    expect(html).not.toContain('Fix in Checks');
  });

  it('keeps the integrity checks', () => {
    expect(render(rows)).toContain('<p>Integrity</p>');
  });
});
