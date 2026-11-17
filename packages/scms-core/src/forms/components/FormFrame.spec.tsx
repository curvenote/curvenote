// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { FormFrame } from './FormFrame.js';

type RenderOptions = { titleHidden?: boolean; wide?: boolean };

function renderFrame({ titleHidden, wide }: RenderOptions = {}) {
  return renderToStaticMarkup(
    <FormFrame
      title="Policies"
      titleHidden={titleHidden}
      wide={wide}
      footer={<button>Next</button>}
    >
      <p>body</p>
    </FormFrame>,
  );
}

describe('FormFrame', () => {
  it('draws no card around the form', () => {
    const html = renderFrame();
    expect(html).not.toContain('shadow-md');
    expect(html).not.toContain('rounded-lg');
  });

  it('shows the step title as the heading', () => {
    expect(renderFrame()).toMatch(/<h2 class="[^"]*text-2xl[^"]*"[^>]*>Policies<\/h2>/);
  });

  it('keeps the step title for screen readers when the step has its own heading', () => {
    expect(renderFrame({ titleHidden: true })).toMatch(
      /<h2 class="[^"]*sr-only[^"]*"[^>]*>Policies</,
    );
    expect(renderFrame()).not.toMatch(/sr-only[^"]*"[^>]*>Policies</);
  });

  it('shows the footer after the form', () => {
    const html = renderFrame();
    expect(html.indexOf('body')).toBeLessThan(html.indexOf('Next'));
  });

  it('is narrower unless the step is wide', () => {
    expect(renderFrame()).toContain('max-w-[720px]');
    expect(renderFrame({ wide: true })).toContain('max-w-[880px]');
  });
});
