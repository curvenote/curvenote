// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { FormFrame } from './FormFrame.js';

const steps = [{ title: 'Categorize' }, { title: 'Preview & submit' }, { title: 'Policies' }];

function renderOnStep(currentStep: number, header?: ReactNode, titleHidden?: boolean) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <FormFrame
        title="Curvenote article"
        header={header}
        titleHidden={titleHidden}
        steps={steps}
        currentStep={currentStep}
        stepHref={(index) => `/draft?step=${index + 1}`}
        footer={null}
      >
        <p>body</p>
      </FormFrame>
    </MemoryRouter>,
  );
}

describe('FormFrame', () => {
  it('links the steps before the current one', () => {
    expect(renderOnStep(1)).toMatch(/<a [^>]*href="\/draft\?step=1"[^>]*>Categorize<\/a>/);
  });

  it('marks the current step', () => {
    expect(renderOnStep(1)).toMatch(
      /<li aria-current="step"[^>]*>(?:(?!<\/li>).)*Preview &amp; submit<\/li>/,
    );
  });

  it('does not link the steps after the current one', () => {
    const html = renderOnStep(1);
    expect(html).toContain('Policies');
    expect(html).not.toContain('href="/draft?step=3"');
  });

  it('shows the header above the steps', () => {
    const html = renderOnStep(0, <p>Submitting to Deposit Site</p>);
    expect(html).toContain('Submitting to Deposit Site');
    expect(html.indexOf('Submitting to Deposit Site')).toBeLessThan(html.indexOf('<ol'));
  });

  it('marks the steps before the current one as done', () => {
    expect(renderOnStep(1)).toMatch(/<li(?:(?!<\/li>).)*Done(?:(?!<\/li>).)*Categorize<\/a><\/li>/);
  });
  it('keeps the step title for screen readers only when the step leads with its own heading', () => {
    expect(renderOnStep(2, null, true)).toMatch(/class="[^"]*sr-only[^"]*"[^>]*>Policies</);
    expect(renderOnStep(2)).not.toMatch(/sr-only[^"]*"[^>]*>Policies</);
  });
});
