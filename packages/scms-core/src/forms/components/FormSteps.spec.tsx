// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { FormSteps } from './FormSteps.js';

const steps = [
  { type: 'questions', title: 'Scope' },
  { type: 'files', title: 'Files' },
  { type: 'checks', title: 'Checks' },
  { type: 'categorize', title: 'Categorize' },
  { type: 'statements', title: 'Policies' },
  { type: 'preview', title: 'Summary' },
] as const;
const CHECKS_INDEX = steps.findIndex((step) => step.type === 'checks');
const stepHref = (index: number) => `/draft?step=${index + 1}`;

type RenderOptions = { stepCount?: number; missingCount?: number; furthestStep?: number };

function render(
  currentStep: number,
  { stepCount = 6, missingCount = 0, furthestStep = currentStep }: RenderOptions = {},
) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/draft']}>
      <FormSteps
        steps={steps.slice(0, stepCount)}
        currentStep={currentStep}
        furthestStep={furthestStep}
        stepHref={stepHref}
        missingCount={missingCount}
        label="Test label"
        status="Draft"
        context="test-site"
      />
    </MemoryRouter>,
  );
}

function item(html: string, title: string): string {
  const end = html.indexOf(`>${title}</span>`);
  const start = Math.max(
    html.lastIndexOf('<a ', end),
    html.lastIndexOf('<span aria-disabled', end),
  );
  return html.slice(start, end + title.length + 8);
}

describe('FormSteps', () => {
  const html = render(2);

  it('is one navigation holding one ordered list of the steps', () => {
    expect(html.match(/<nav /g)).toHaveLength(1);
    expect(html).toContain('aria-label="Submission steps"');
    expect(html.match(/<ol[ >]/g)).toHaveLength(1);
    expect(html.match(/<li[ >]/g)).toHaveLength(6);
  });

  it('ticks the steps before the current one and links them', () => {
    for (const [index, title] of ['Scope', 'Files'].entries()) {
      expect(item(html, title)).toContain(`href="/draft?step=${index + 1}"`);
      expect(item(html, title)).toContain('lucide-circle-check');
    }
  });

  it('tells screen readers which steps are done', () => {
    const later = render(3, { missingCount: 5 });
    for (const title of ['Scope', 'Files']) {
      expect(item(later, title)).toMatch(/<span class="sr-only">Done: <\/span>/);
    }
    expect(item(later, 'Checks')).toMatch(/<span class="sr-only">Done, items missing: <\/span>/);
    for (const title of ['Categorize', 'Policies']) {
      expect(item(later, title)).not.toContain('Done:');
    }
  });

  it('marks the current step once', () => {
    expect(item(html, 'Checks')).toContain('aria-current="step"');
    expect(item(html, 'Checks')).toContain('lucide-circle-dot');
    expect(html.match(/aria-current=/g)).toHaveLength(1);
  });

  it('shows later steps but does not link them', () => {
    for (const title of ['Categorize', 'Policies', 'Summary']) {
      expect(item(html, title)).toMatch(/^<span aria-disabled="true"/);
      expect(item(html, title)).not.toContain('href=');
      expect(item(html, title)).toContain('lucide-circle');
    }
  });

  it('keeps the steps the author already reached after the current one as links, still done', () => {
    const back = render(1, { furthestStep: 3 });
    for (const [index, title] of ['Scope', 'Checks', 'Categorize'].entries()) {
      const at = [0, 2, 3][index];
      expect(item(back, title)).toContain(`href="/draft?step=${at + 1}"`);
      expect(item(back, title)).toContain('lucide-circle-check');
      expect(item(back, title)).not.toContain('aria-current');
    }
    expect(item(back, 'Policies')).toMatch(/^<span aria-disabled="true"/);
    expect(back.match(/aria-current=/g)).toHaveLength(1);
  });

  it('colors the line up to the furthest step', () => {
    expect(render(1, { furthestStep: 3 }).match(/bg-primary/g)).toHaveLength(3);
  });

  it('warns on a reached Checks step after the current one', () => {
    const back = render(0, { furthestStep: 3, missingCount: 5 });
    expect(item(back, 'Checks')).toContain('lucide-circle-alert');
    expect(back).toMatch(/Checks<\/span>(?:(?!<\/a>).)*5 missing/);
  });

  it('says where the author is, in both layouts', () => {
    expect(html).toContain('3/6');
    expect(html).toContain('Step 3 of 6');
    expect(html).toContain('Test label');
    expect(html).toContain('test-site');
  });

  it('shows the status as a badge beside the label, not inside it', () => {
    expect(html).toMatch(/Test label<\/span><[a-z]+ [^>]*>Draft<\/[a-z]+>/);
    expect(html).not.toContain('Test label Draft');
  });

  it('names the next step, and none after the last', () => {
    expect(html).toContain('Next: Categorize');
    expect(render(5)).not.toContain('Next:');
  });

  it('works for a form with three steps', () => {
    const short = render(0, { stepCount: 3 });
    expect(item(short, 'Scope')).toContain('aria-current="step"');
    expect(item(short, 'Files')).toMatch(/^<span aria-disabled="true"/);
    expect(short).not.toContain('Categorize');
  });

  it('shows no badge when nothing is missing', () => {
    expect(render(3)).not.toContain('missing');
  });

  it('counts the missing checks after the Checks title, and warns instead of ticking', () => {
    const later = render(3, { missingCount: 5 });
    expect(later).toMatch(/Checks<\/span>(?:(?!<\/a>).)*5 missing/);
    expect(item(later, 'Checks')).toContain('lucide-circle-alert');
    expect(item(later, 'Files')).toContain('lucide-circle-check');
  });

  it('counts the missing checks while the author is on the Checks step', () => {
    const current = render(CHECKS_INDEX, { missingCount: 5 });
    expect(current).toMatch(/Checks<\/span>(?:(?!<\/a>).)*5 missing/);
    expect(item(current, 'Checks')).toContain('lucide-circle-dot');
  });

  it('keeps the badge off a step not reached yet', () => {
    expect(render(1, { missingCount: 5 })).not.toContain('5 missing');
  });
});
