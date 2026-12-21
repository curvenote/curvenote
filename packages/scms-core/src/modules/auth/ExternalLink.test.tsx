// @vitest-environment jsdom
import { act } from 'react';
// eslint-disable-next-line import/no-extraneous-dependencies
import { createRoot, type Root } from 'react-dom/client';
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, it } from 'vitest';
import { ExternalLink } from './ExternalLink.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

async function draw(node: React.ReactNode) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root!.render(node));
  return container.querySelector('a')!;
}

describe('ExternalLink', () => {
  it('opens in a new tab without giving the page a handle on this one', async () => {
    const a = await draw(<ExternalLink href="https://example.org/terms">Terms</ExternalLink>);
    expect(a.getAttribute('href')).toBe('https://example.org/terms');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noreferrer noopener');
    expect(a.textContent).toBe('Terms');
  });

  it('is underlined unless the caller says otherwise', async () => {
    await draw(
      <>
        <ExternalLink href="https://example.org">Plain</ExternalLink>
        <ExternalLink href="https://example.org" className="no-underline hover:underline">
          Styled
        </ExternalLink>
      </>,
    );
    const [plain, styled] = [...container!.querySelectorAll('a')];
    expect(plain.className).toBe('underline');
    expect(styled.className.split(' ')).toEqual(['no-underline', 'hover:underline']);
  });
});
