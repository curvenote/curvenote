// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

type LinkProps = { to: string; children?: ReactNode };

vi.mock('react-router', () => ({
  Link: ({ to, children }: LinkProps) => <a href={to}>{children}</a>,
}));

import { DoiSetupNotice } from './DoiSetupNotice.js';
import type { DoiSetupNotice as Notice } from './setupNotice.js';

const backUrl = '/app/sites/opennotes/submissions/s1';

function render(notice: Notice) {
  return renderToStaticMarkup(<DoiSetupNotice notice={notice} siteTitle="OpenNotes Journal" />);
}

describe('DoiSetupNotice', () => {
  it('promises the way back before setup', () => {
    expect(render({ kind: 'return_after_setup' })).toContain(
      'When you’re done, we’ll take you back to your article.',
    );
  });

  it('asks for kinds and links to them', () => {
    const html = render({ kind: 'choose_kinds' });
    expect(html).toContain('One more step:');
    expect(html).toContain('choose which kinds of submissions get DOIs.');
    expect(html).toMatch(/<a[^>]*href="#doi-eligible-kinds"[^>]*>Choose kinds<\/a>/);
  });

  it('says the site is set up and leads back to the article', () => {
    const html = render({ kind: 'set_up', backUrl });
    expect(html).toContain('You’re set up.');
    expect(html).toContain('Eligible articles on OpenNotes Journal can now get DOIs.');
    expect(html).toMatch(new RegExp(`<a[^>]*href="${backUrl}"[^>]*>Back to your article</a>`));
  });

  it('says the site is set up without a way back when not opened from an article', () => {
    const html = render({ kind: 'set_up', backUrl: null });
    expect(html).toContain('You’re set up.');
    expect(html).not.toContain('Back to your article');
  });

  it('explains the wait for the Crossref role and keeps the way back', () => {
    const html = render({ kind: 'awaiting_role', backUrl });
    expect(html).toContain(
      'Your prefix is saved. DOIs can be registered once Curvenote links your Crossref role.',
    );
    expect(html).toContain('Back to your article');
    expect(html).not.toContain('You’re set up.');
  });

  it('keeps the alert prose styles off the bold text', () => {
    expect(render({ kind: 'set_up', backUrl })).toContain(
      '<strong class="not-prose">You’re set up.</strong>',
    );
    expect(render({ kind: 'choose_kinds' })).toContain(
      '<strong class="not-prose">One more step:</strong>',
    );
  });

  it('puts its button in the alert action slot, at the end of the line', () => {
    const slot =
      /<div class="not-prose"><a[^>]*>(Back to your article|Choose kinds)<\/a><\/div><\/div><\/div>$/;
    expect(render({ kind: 'set_up', backUrl })).toMatch(slot);
    expect(render({ kind: 'choose_kinds' })).toMatch(slot);
    expect(render({ kind: 'awaiting_role', backUrl })).toMatch(slot);
  });

  it('shows nothing without a notice', () => {
    expect(render(null)).toBe('');
  });
});
