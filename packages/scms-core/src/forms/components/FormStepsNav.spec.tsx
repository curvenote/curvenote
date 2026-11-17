// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { FormStepsNav } from './FormStepsNav.js';

const steps = [
  { type: 'questions', title: 'Scope' },
  { type: 'files', title: 'Files' },
  { type: 'checks', title: 'Checks' },
  { type: 'categorize', title: 'Categorize' },
  { type: 'statements', title: 'Policies' },
  { type: 'preview', title: 'Summary' },
] as const;
const stepHref = (index: number) => `/draft?step=${index + 1}`;

type RenderOptions = { stepCount?: number; missingCount?: number };

function render(currentStep: number, { stepCount = 6, missingCount = 0 }: RenderOptions = {}) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/draft']}>
      <FormStepsNav
        steps={steps.slice(0, stepCount)}
        currentStep={currentStep}
        stepHref={stepHref}
        header={<p>test-site</p>}
        back={{ label: 'A work', url: '/app/works/w1' }}
        missingCount={missingCount}
      />
    </MemoryRouter>,
  );
}

function openMenu(html: string): string {
  return html.slice(html.lastIndexOf('test-site'));
}

function item(html: string, title: string): string {
  const end = html.indexOf(`>${title}</span>`);
  const start = Math.max(
    html.lastIndexOf('<a ', end),
    html.lastIndexOf('<span aria-disabled', end),
  );
  return html.slice(start, end + title.length + 8);
}

describe('FormStepsNav', () => {
  const html = openMenu(render(2));

  it('ticks the steps before the current one and links them', () => {
    for (const [index, title] of ['Scope', 'Files'].entries()) {
      expect(item(html, title)).toContain(`href="/draft?step=${index + 1}"`);
      expect(item(html, title)).toContain('lucide-circle-check');
    }
  });

  it('tells screen readers which steps are done', () => {
    const later = openMenu(render(3, { missingCount: 5 }));
    for (const title of ['Scope', 'Files']) {
      expect(item(later, title)).toMatch(/<span class="sr-only">Done: <\/span>/);
    }
    expect(item(later, 'Checks')).toMatch(/<span class="sr-only">Done, items missing: <\/span>/);
    for (const title of ['Categorize', 'Policies']) {
      expect(item(later, title)).not.toContain('Done:');
    }
  });

  it('marks the current step, even with no step in the address', () => {
    expect(item(html, 'Checks')).toContain('aria-current="page"');
    expect(item(html, 'Checks')).toContain('lucide-circle-dot');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  });

  it('shows later steps but does not link them', () => {
    for (const title of ['Categorize', 'Policies', 'Summary']) {
      expect(item(html, title)).toMatch(/^<span aria-disabled="true"/);
      expect(item(html, title)).not.toContain('href=');
    }
  });

  it('works for a form with three steps', () => {
    const short = openMenu(render(0, { stepCount: 3 }));
    expect(item(short, 'Scope')).toContain('aria-current="page"');
    expect(item(short, 'Files')).toMatch(/^<span aria-disabled="true"/);
    expect(item(short, 'Checks')).toMatch(/^<span aria-disabled="true"/);
    expect(short).not.toContain('Categorize');
  });

  it('shows no badge when nothing is missing', () => {
    expect(render(3)).not.toContain('missing');
  });

  it('counts the missing checks after the Checks title, and warns instead of ticking', () => {
    const later = openMenu(render(3, { missingCount: 5 }));
    expect(later).toMatch(/Checks<\/span>(?:(?!<\/a>).)*5 missing/);
    expect(item(later, 'Checks')).toContain('lucide-circle-alert');
    expect(item(later, 'Files')).toContain('lucide-circle-check');
  });

  it('keeps the badge off a step not reached yet', () => {
    expect(render(1, { missingCount: 5 })).not.toContain('5 missing');
  });

  it('shows the header and goes back where it is told', () => {
    const full = render(0);
    expect(full).toContain('test-site');
    expect(full).toContain('href="/app/works/w1"');
  });
});
