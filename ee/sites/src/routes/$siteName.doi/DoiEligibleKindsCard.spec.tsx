// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

type FormProps = { children?: ReactNode };
type LinkProps = { to: string; className?: string; children?: ReactNode };

vi.mock('react-router', () => ({
  useFetcher: () => ({
    state: 'idle',
    data: undefined,
    Form: ({ children }: FormProps) => <form>{children}</form>,
  }),
  Link: ({ to, className, children }: LinkProps) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

import { DoiEligibleKindsCard } from './DoiEligibleKindsCard.js';
import type { EligibleKindDTO } from '../../backend/doi/types.js';

function render(
  kinds: EligibleKindDTO[],
  journalTitle: string | null = null,
  articleKindId: string | null = null,
) {
  return renderToStaticMarkup(
    <DoiEligibleKindsCard
      kinds={kinds}
      kindsUrl="/app/sites/science/kinds"
      journalTitle={journalTitle}
      articleKindId={articleKindId}
    />,
  );
}

describe('DoiEligibleKindsCard', () => {
  const post = { id: 'kind-post', title: 'Post', doiContentType: null, publishedCount: 5 };
  const research = {
    id: 'kind-article',
    title: 'Research Article',
    doiContentType: null,
    publishedCount: 0,
  };

  it('marks the kind of the article setup was opened from', () => {
    const html = render([post, research], null, 'kind-post');
    expect(html).toContain('5 published · incl. this article');
    expect(html.match(/incl\. this article/g)).toHaveLength(1);
  });

  it('marks no kind when setup was not opened from an article', () => {
    expect(render([post, research])).not.toContain('incl. this article');
  });

  it('can be reached from the setup notice', () => {
    expect(render([post])).toContain('id="doi-eligible-kinds"');
  });

  it('shows each kind checked as saved, and links to the kinds settings', () => {
    const html = render([
      { id: 'kind-article', title: 'Article', doiContentType: 'PREPRINT', publishedCount: 0 },
      { id: 'kind-blog', title: 'Blog', doiContentType: null, publishedCount: 0 },
    ]);
    expect(html).toContain('Article');
    expect(html).toContain('Blog');
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(html).toContain('href="/app/sites/science/kinds"');
    expect(html).toContain('name="intent" value="update-kind-mapping"');
    expect(html).not.toContain('name="occ"');
  });

  it('lays the kinds out under Submission Kind, Published and DOI content type columns', () => {
    const html = render([
      { id: 'kind-post', title: 'Post', doiContentType: null, publishedCount: 5 },
      { id: 'kind-article', title: 'Research Article', doiContentType: null, publishedCount: 0 },
    ]);
    expect(html).toContain(
      'Choose which enabled Submission Kinds can receive DOIs and how they should be registered.',
    );
    expect(html).toMatch(/Submission Kind<\/div><div>Published<\/div><div>DOI content type<\/div>/);
    expect(html).toContain('5 published');
    expect(html).toContain('0 published');
  });

  it('says new kinds get no DOIs until checked, next to the kinds settings link', () => {
    const html = render([]);
    expect(html).toContain('New Submission Kinds don&#x27;t get DOIs until you check them here.');
    expect(html).not.toContain('Newly enabled Submission Kinds');
  });

  it('says so when the site has no kinds', () => {
    expect(render([])).toContain('This Site has no Submission Kinds yet.');
  });

  it('shows one short notice, marks each flagged kind with an icon, and holds Save', () => {
    const html = render([
      {
        id: 'kind-article',
        title: 'Article',
        doiContentType: 'JOURNAL_ARTICLE',
        publishedCount: 0,
      },
      {
        id: 'kind-example',
        title: 'Example Content',
        doiContentType: 'JOURNAL_ARTICLE',
        publishedCount: 0,
      },
      { id: 'kind-blog', title: 'Blog', doiContentType: 'PREPRINT', publishedCount: 0 },
    ]);
    const notice =
      'Journal Article needs a journal. Set one up, or choose another type for the marked Kinds.';
    expect(html.split(notice)).toHaveLength(2);
    expect(html).toContain('id="doi-kinds-journal-missing"');
    expect(html).not.toContain('aria-invalid=');
    expect(html.match(/aria-describedby="doi-kinds-journal-missing"/g)).toHaveLength(2);
    const triggers = html.match(/<button[^>]*role="combobox"[^>]*>.*?<\/button>/g) ?? [];
    expect(triggers).toHaveLength(3);
    const [article, example, blog] = triggers;
    for (const flagged of [article, example]) {
      expect(flagged).toContain('aria-describedby="doi-kinds-journal-missing"');
      expect(flagged).toMatch(/<svg[^>]*lucide-triangle-alert[^>]*aria-hidden="true"/);
    }
    expect(blog).not.toContain('aria-describedby');
    expect(blog).not.toMatch(/<svg[^>]*lucide-triangle-alert/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[^<]*Save/);
  });

  it('does not flag Journal Article on a Journal Site', () => {
    const html = render(
      [
        {
          id: 'kind-article',
          title: 'Computational Article',
          doiContentType: 'JOURNAL_ARTICLE',
          publishedCount: 0,
        },
      ],
      'Elemental Microscopy',
    );
    expect(html).not.toContain('needs a journal');
    expect(html).not.toMatch(/lucide-triangle-alert/);
    expect(html).not.toContain('doi-kinds-journal-missing');
    expect(html).not.toContain('aria-describedby');
  });
});
