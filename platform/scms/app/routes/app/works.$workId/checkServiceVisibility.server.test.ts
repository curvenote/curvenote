/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import type { ServerExtension } from '@curvenote/scms-core';

const userHasScope = vi.hoisted(() => vi.fn());
vi.mock('@curvenote/scms-server', () => ({ userHasScope }));

import { checkServicesForUser } from './checkServiceVisibility.server';

const noop = () => null;
const service = (id: string, scopes?: string[]) => ({
  id,
  name: id,
  description: id,
  sectionHeaderComponent: noop,
  sectionActivityComponent: noop,
  ...(scopes ? { scopes } : {}),
});

const extension = {
  id: 'example-ext',
  name: 'Example',
  description: 'Example',
  registerNavigation: () => [],
  getChecks: () => [service('example-open'), service('example-gated', ['ext:example:read'])],
} as unknown as ServerExtension;

const config = { app: { extensions: { 'example-ext': { checks: true } } } } as unknown as AppConfig;

describe('checkServicesForUser', () => {
  it('hides a check that names scopes from a user without them', () => {
    userHasScope.mockReturnValue(false);
    const { visible, hiddenIds } = checkServicesForUser(config, { id: 'author' } as never, [
      extension,
    ]);
    expect(visible.map((s) => s.id)).toEqual(['example-open']);
    expect(hiddenIds).toEqual(['example-gated']);
  });

  it('shows it to a user who holds them', () => {
    userHasScope.mockImplementation((_user, scope) => scope === 'ext:example:read');
    const { visible, hiddenIds } = checkServicesForUser(config, { id: 'admin' } as never, [
      extension,
    ]);
    expect(visible.map((s) => s.id)).toEqual(['example-open', 'example-gated']);
    expect(hiddenIds).toEqual([]);
  });

  it('still hides the runs of a gated check whose extension has checks off', () => {
    userHasScope.mockReturnValue(false);
    const off = { app: { extensions: {} } } as unknown as AppConfig;
    expect(checkServicesForUser(off, { id: 'author' } as never, [extension])).toEqual({
      visible: [],
      hiddenIds: ['example-gated'],
    });
  });
});
