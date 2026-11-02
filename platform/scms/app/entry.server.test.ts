// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect, vi } from 'vitest';
import { registerExtensionsForNavigation } from '@curvenote/scms-core';
import type * as ScmsCore from '@curvenote/scms-core';
import { getAppExtensions } from '@curvenote/scms-server';
import { extensions } from './extensions/server';
import { extensions as clientExtensions } from './extensions/client';
import './entry.server';

vi.mock('@curvenote/scms-core', async (importOriginal) => ({
  ...(await importOriginal<typeof ScmsCore>()),
  registerExtensionsForNavigation: vi.fn(),
}));

describe('entry.server', () => {
  it('registers the app extensions when the module loads, before any loader runs', () => {
    expect(getAppExtensions()).toBe(extensions);
  });

  it('registers the navigation extensions when the module loads, before any loader runs', () => {
    expect(registerExtensionsForNavigation).toHaveBeenCalledWith(clientExtensions);
  });
});
