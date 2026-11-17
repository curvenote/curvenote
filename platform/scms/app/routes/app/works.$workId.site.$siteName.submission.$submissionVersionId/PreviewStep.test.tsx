/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type * as ReactRouter from 'react-router';
import { PreviewStep } from './PreviewStep';

const { useRouteLoaderData } = vi.hoisted(() => ({ useRouteLoaderData: vi.fn() }));

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactRouter>()),
  useRouteLoaderData,
}));

vi.mock('../works.$workId/MystPackageAccordion', () => ({
  MystPackageAccordion: () => null,
}));

function workVersion(id: string, dateCreated: string, draft = false) {
  return {
    id,
    work_id: 'w_4f2a',
    title: 'A careful note-taking strategy for small garden projects',
    authors: ['María López'],
    contains: [],
    date_created: dateCreated,
    draft,
  };
}

const versions = [
  workVersion('wv_v2', '2026-03-02T10:00:00.000Z'),
  workVersion('wv_upload', '2026-02-11T10:00:00.000Z', true),
  workVersion('wv_v1', '2026-01-20T10:00:00.000Z'),
];

function render() {
  return renderToStaticMarkup(
    <MemoryRouter>
      <PreviewStep
        workVersionId="wv_v2"
        sections={[{ title: 'Categorize', href: '/draft?step=1', content: <p>Special issue</p> }]}
      />
    </MemoryRouter>,
  );
}

describe('PreviewStep', () => {
  it('opens with the title and authors of the work version being submitted', () => {
    useRouteLoaderData.mockReturnValue({ versions });
    const html = render();
    expect(html).toContain('A careful note-taking strategy for small garden projects');
    expect(html).toContain('María López');
    expect(html).not.toContain('Work · v');
  });

  it('shows no work title outside the work layout', () => {
    useRouteLoaderData.mockReturnValue(undefined);
    expect(render()).not.toContain('A careful note-taking strategy');
  });

  it('shows each earlier step with a link to edit it', () => {
    useRouteLoaderData.mockReturnValue({ versions });
    const html = render();
    expect(html).toContain('Categorize');
    expect(html).toMatch(/<a [^>]*href="\/draft\?step=1"[^>]*>Edit<\/a>/);
    expect(html).toContain('<p>Special issue</p>');
  });

  it('shows every step as a row of one bordered panel', () => {
    useRouteLoaderData.mockReturnValue({ versions });
    expect(render()).toMatch(
      /<div class="[^"]*rounded-md border[^"]*divide-y[^"]*">(?:(?!<\/div><\/div>$).)*<h3[^>]*>Categorize<\/h3>/,
    );
  });

  it('puts the label in its own column, left of the content', () => {
    useRouteLoaderData.mockReturnValue({ versions });
    const html = render();
    expect(html).toMatch(/<h3 class="[^"]*basis-40[^"]*"[^>]*>Categorize<\/h3>/);
    expect(html.indexOf('Categorize</h3>')).toBeLessThan(html.indexOf('Special issue'));
    expect(html.indexOf('Special issue')).toBeLessThan(html.indexOf('>Edit<'));
  });
});
