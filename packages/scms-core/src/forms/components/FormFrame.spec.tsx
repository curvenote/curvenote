// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { FormFrame } from './FormFrame.js';

const steps = [{ title: 'Categorize' }, { title: 'Preview & submit' }, { title: 'Policies' }];

function renderOnStep(currentStep: number) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <FormFrame
        title="Curvenote article"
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
});
