/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type * as ReactRouter from 'react-router';
import type * as scmsCore from '@curvenote/scms-core';
import { DraftIntegrityChecks } from './DraftIntegrityChecks';

const { useRouteLoaderData } = vi.hoisted(() => ({ useRouteLoaderData: vi.fn() }));

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactRouter>()),
  useRouteLoaderData,
}));

const { checkSummaryRows } = vi.hoisted(() => ({ checkSummaryRows: vi.fn() }));

vi.mock('@curvenote/scms-core', async (importOriginal) => ({
  ...(await importOriginal<typeof scmsCore>()),
  checkSummaryRows,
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
        <DraftIntegrityChecks workVersionId="wv_v3" siteTitle="Test Site" />
      </MemoryRouter>,
    );
    expect(html).toBe('');
  });

  it('lists the integrity checks that ran on the version', () => {
    useRouteLoaderData.mockReturnValue({
      userScopes: ['app:works:checks:feature'],
      versions: [{ id: 'wv_v3', draft: false }],
      checkServiceRunsByWorkVersionId: {},
    });
    checkSummaryRows.mockReturnValue([
      { id: 'proofig', name: 'Proofig', entry: undefined, service: undefined },
    ]);
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <DraftIntegrityChecks workVersionId="wv_v3" siteTitle="Test Site" />
      </MemoryRouter>,
    );
    expect(html).toContain('Additional Checks');
    expect(html).toContain('Proofig');
    expect(html).toContain('Check results aren&#x27;t sent to Test Site with your submission.');
  });

  it('renders nothing when no integrity check ran on the version', () => {
    useRouteLoaderData.mockReturnValue({
      userScopes: ['app:works:checks:feature'],
      versions: [],
      checkServiceRunsByWorkVersionId: {},
    });
    checkSummaryRows.mockReturnValue([]);
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <DraftIntegrityChecks workVersionId="wv_v3" siteTitle="Test Site" />
      </MemoryRouter>,
    );
    expect(html).toBe('');
  });
});
