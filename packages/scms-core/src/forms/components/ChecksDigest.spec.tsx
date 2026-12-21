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
      <ChecksDigest rows={rows} fixHref="/draft?step=3" />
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

  it('does not list what was found', () => {
    expect(render(rows)).not.toContain('found in your work');
  });

  it('says nothing is missing when every check passes', () => {
    const html = render(rows.slice(0, 2));
    expect(html).toContain('Nothing missing from your paper');
    expect(html).not.toContain('Fix in Checks');
  });

  it('says nothing is missing when only optional checks fail', () => {
    const orcid: ChecksRow = { ...missing('orcid', 'ORCID'), optional: true };
    const html = render([found('title', 'Title'), orcid]);
    expect(html).toContain('Nothing missing from your paper');
    expect(html).not.toContain('ORCID');
  });

  it('does not list an optional check among the missing ones', () => {
    const orcid: ChecksRow = { ...missing('orcid', 'ORCID'), optional: true };
    const html = render([missing('abstract', 'Abstract'), orcid]);
    expect(html).toContain('1 missing from your paper: Abstract');
  });

  it('leaves out the integrity checks, which are not sent to the site', () => {
    expect(render(rows)).not.toContain('Additional Checks');
  });
});
