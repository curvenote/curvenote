/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type * as ReactRouter from 'react-router';
import { DraftIntegrityChecks } from './DraftIntegrityChecks';

const { useRouteLoaderData } = vi.hoisted(() => ({ useRouteLoaderData: vi.fn() }));

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactRouter>()),
  useRouteLoaderData,
}));

vi.mock('../works.$workId/useClientCheckServices', () => ({
  useClientCheckServices: () => [],
}));

describe('DraftIntegrityChecks', () => {
  it('shows nothing to a user without the checks feature', () => {
    useRouteLoaderData.mockReturnValue({
      userScopes: [],
      versions: [],
      checkServiceRunsByWorkVersionId: {},
    });
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <DraftIntegrityChecks workVersionId="wv_v3" />
      </MemoryRouter>,
    );
    expect(html).toBe('');
  });

  it('says when no integrity check ran on the version', () => {
    useRouteLoaderData.mockReturnValue({
      userScopes: ['app:works:checks:feature'],
      versions: [],
      checkServiceRunsByWorkVersionId: {},
    });
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <DraftIntegrityChecks workVersionId="wv_v3" />
      </MemoryRouter>,
    );
    expect(html).toContain('Integrity');
    expect(html).toContain('No integrity checks ran on this version.');
  });
});
