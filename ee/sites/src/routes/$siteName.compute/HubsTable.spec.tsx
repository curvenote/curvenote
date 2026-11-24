// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { ComputeHubDTO } from '@curvenote/scms-core';

const fetcher = vi.hoisted(() => ({ state: 'idle', data: undefined, submit: vi.fn() }));

vi.mock('react-router', () => ({
  useFetcher: () => fetcher,
  useLocation: () => ({ pathname: '/app/sites/scipy/compute', search: '', hash: '' }),
}));

import { HubsTable } from './HubsTable.js';

const site = { title: 'Example Proceedings' };
const hub: ComputeHubDTO = {
  id: 'hub-1',
  kind: 'BINDERHUB',
  url: 'https://mybinder.org/',
  title: 'mybinder.org',
  description: 'The public Binder',
  icon: null,
  client_proxy_url: null,
  git_puller_target_path: null,
};

describe('HubsTable', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    fetcher.submit.mockClear();
  });

  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
  });

  const rows = () => [...container.querySelectorAll('tbody tr')].map((tr) => tr.textContent);

  it('shows each hub’s details and what uses it, and checks its health', () => {
    act(() =>
      root.render(
        <HubsTable
          site={site}
          hubs={[
            { hub, usedBy: ['The site', 'Article'] },
            { hub: { ...hub, id: 'hub-2', title: 'Spare', description: null }, usedBy: [] },
          ]}
          unregistered={[]}
        />,
      ),
    );

    const [used, unused] = rows();
    expect(used).toContain('mybinder.org');
    expect(used).toContain('The public Binder');
    expect(used).toContain('https://mybinder.org/');
    expect(used).toContain('The site, Article');
    expect(unused).toContain('Not in use');
    expect(fetcher.submit).toHaveBeenCalledWith(
      { intent: 'check-health', hubId: 'hub-1' },
      expect.anything(),
    );
  });

  it('marks a server set in the theme config as a legacy hub assignment, which it can’t check', () => {
    act(() =>
      root.render(
        <HubsTable
          site={site}
          hubs={[]}
          unregistered={[
            {
              server: { kind: 'BINDERHUB', url: 'https://binder.example.org/' },
              usedBy: 'The site',
            },
          ]}
        />,
      ),
    );

    expect(rows()[0]).toContain('Legacy hub assignment');
    expect(rows()[0]).toContain('Can’t be checked');
  });

  it('says the site has no compute when no hub is on it', () => {
    act(() => root.render(<HubsTable site={site} hubs={[]} unregistered={[]} />));

    expect(rows()[0]).toContain('No compute hub is on this site');
    expect(container.querySelector('tbody button')?.textContent).toBe('Curvenote support');
  });
});
