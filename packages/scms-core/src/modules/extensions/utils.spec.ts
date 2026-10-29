// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { getEnabledExtensionConfigs, getExtensionConfig } from './utils.js';

function appConfigWith(extensions: Record<string, unknown> | undefined): AppConfig {
  return { app: { extensions } } as unknown as AppConfig;
}

describe('getEnabledExtensionConfigs', () => {
  it('keeps extensions without an enabled key', () => {
    const config = appConfigWith({ 'admin-inbox': { routes: true } });
    expect(getEnabledExtensionConfigs(config)).toEqual({ 'admin-inbox': { routes: true } });
  });

  it('drops extensions with enabled set to false', () => {
    const config = appConfigWith({
      'admin-inbox': { enabled: false, routes: true },
      sites: { enabled: true, routes: true },
    });
    expect(Object.keys(getEnabledExtensionConfigs(config))).toEqual(['sites']);
  });

  it('drops entries that are not objects', () => {
    const config = appConfigWith({ 'admin-inbox': null, sites: true });
    expect(getEnabledExtensionConfigs(config)).toEqual({});
  });

  it('returns an empty map when no extensions are configured', () => {
    expect(getEnabledExtensionConfigs(appConfigWith(undefined))).toEqual({});
  });
});

describe('getExtensionConfig', () => {
  it('returns undefined for a disabled extension', () => {
    const config = appConfigWith({ 'admin-inbox': { enabled: false, routes: true } });
    expect(getExtensionConfig(config, 'admin-inbox')).toBeUndefined();
  });

  it('returns the config of an enabled extension', () => {
    const config = appConfigWith({ 'admin-inbox': { routes: true } });
    expect(getExtensionConfig(config, 'admin-inbox')).toEqual({ routes: true });
  });
});
