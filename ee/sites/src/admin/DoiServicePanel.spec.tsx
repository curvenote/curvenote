// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const fetcher = vi.hoisted(() => ({ state: 'idle', data: undefined as unknown, submit: () => {} }));
vi.mock('react-router', () => ({ useFetcher: () => fetcher }));

import { DoiServicePanel } from './DoiServicePanel.js';

const configured = {
  url: 'https://doi.example.com',
  token: '****************',
  configProblem: null,
};
const muted = (message: string) => `<p class="text-sm text-muted-foreground">${message}</p>`;

describe('DoiServicePanel', () => {
  it('shows the url and a masked token, and offers the test', () => {
    fetcher.data = undefined;
    const html = renderToStaticMarkup(<DoiServicePanel config={configured} />);
    expect(html).toContain('https://doi.example.com');
    expect(html).toContain('****************');
    expect(html).toContain('Test connection');
    expect(html).not.toContain('disabled=""');
  });

  it('warns with the problem that blocks DOI registration, and disables the test', () => {
    fetcher.data = undefined;
    const message = 'DOI registration is blocked: url is not set.';
    const config = { ...configured, configProblem: { blocksRegistration: true, message } };
    const html = renderToStaticMarkup(<DoiServicePanel config={config} />);
    expect(html).toContain(message);
    expect(html).not.toContain(muted(message));
    expect(html).toContain('disabled=""');
  });

  it('says why the test is disabled, without a warning, where DOIs are not registered', () => {
    fetcher.data = undefined;
    const message = 'Test connection is disabled: url is not set.';
    const config = { ...configured, configProblem: { blocksRegistration: false, message } };
    const html = renderToStaticMarkup(<DoiServicePanel config={config} />);
    expect(html).toContain(muted(message));
    expect(html).toContain('disabled=""');
  });

  it('says not set for an empty url and token', () => {
    fetcher.data = undefined;
    const html = renderToStaticMarkup(
      <DoiServicePanel config={{ ...configured, url: '', token: '' }} />,
    );
    expect(html.match(/>not set</g)).toHaveLength(2);
  });

  it('keeps the reason a failed test gave next to the button', () => {
    fetcher.data = { error: { type: 'general', message: 'DOI service refused the token (401)' } };
    const html = renderToStaticMarkup(<DoiServicePanel config={configured} />);
    expect(html).toContain('Test failed · DOI service refused the token (401)');
    expect(html).not.toContain('Service is up');
  });

  it('announces the test result in a status region that is there before the result', () => {
    fetcher.data = undefined;
    const before = renderToStaticMarkup(<DoiServicePanel config={configured} />);
    expect(before).toContain('role="status"');
    fetcher.data = { success: true, origin: 'scms.example.com' };
    const after = renderToStaticMarkup(<DoiServicePanel config={configured} />);
    expect(after).toMatch(/role="status"[^>]*>.*Service is up/);
  });

  it('shows the origin DOIs are added under once the test passes', () => {
    fetcher.data = { success: true, origin: 'scms.example.com' };
    const html = renderToStaticMarkup(<DoiServicePanel config={configured} />);
    expect(html).toContain('Service is up');
    expect(html).toContain('scms.example.com');
  });
});
