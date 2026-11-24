/* eslint-disable import/no-extraneous-dependencies */
/**
 * When the server first loads its config, it checks the signing secrets once and logs
 * one error line naming the keys. It does not throw, so a bad config that got past the build
 * cannot take the site down, and it does not run again on later calls.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  loaded: undefined as any,
  loadValidatedConfig: vi.fn(),
}));

vi.mock('@app-config/config', () => ({
  loadValidatedConfig: state.loadValidatedConfig,
}));

const SHARED = 'shared-4d9b2e7a1c6f3e8b5a0d9c2f7e4b1a6d';

function configWith(api: Record<string, unknown>) {
  return {
    api: {
      jwtSigningSecret: 'jwt-7c1f0a9e5b2d4c8a9f3e6b1d0c7a5e2f',
      handshakeSigningSecret: 'hs-4d9b2e7a1c6f3e8b5a0d9c2f7e4b1a6d',
      previewSigningSecret: 'pv-9e2c5b8f1a4d7c0e3b6f9a2d5c8e1b4f',
      authCookieSecret: 'ac-2f5c8e1b4a7d0f3c6e9b2a5d8f1c4e7b',
      sessionSecret: 'ss-6a9d2c5f8b1e4a7d0c3f6b9e2a5d8c1f',
      privateCDNSigningInfo: {},
      ...api,
    },
  };
}

async function freshGetConfig() {
  vi.resetModules();
  const mod = await import('../../src/app-config.server.js');
  return mod.getConfig;
}

describe('getConfig checks the signing secrets once, when the config first loads', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    state.loadValidatedConfig.mockReset();
    state.loadValidatedConfig.mockImplementation(async () => state.loaded);
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('logs one error line naming both keys when two secrets share a value, and still returns the config', async () => {
    const fullConfig = configWith({ handshakeSigningSecret: SHARED, previewSigningSecret: SHARED });
    state.loaded = { fullConfig, environment: 'production' };
    const getConfig = await freshGetConfig();

    await expect(getConfig()).resolves.toBe(fullConfig);
    await getConfig();
    await getConfig();

    expect(state.loadValidatedConfig).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const line = errorSpy.mock.calls[0].map(String).join(' ');
    expect(line).toContain('api.handshakeSigningSecret');
    expect(line).toContain('api.previewSigningSecret');
    expect(line).not.toContain('\n');
    expect(line).not.toContain(SHARED);
  });

  it('reports short and sample values outside test, ci-test and development', async () => {
    state.loaded = {
      fullConfig: configWith({ queueConsumerSecret: 'qwerty' }),
      environment: 'staging',
    };
    const getConfig = await freshGetConfig();
    await getConfig();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const line = errorSpy.mock.calls[0].map(String).join(' ');
    expect(line).toContain('api.queueConsumerSecret');
    expect(line).not.toContain('qwerty');
  });

  it('does not report a short value in development', async () => {
    state.loaded = {
      fullConfig: configWith({ queueConsumerSecret: 'dev-short' }),
      environment: 'development',
    };
    const getConfig = await freshGetConfig();
    await getConfig();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('logs nothing when the secrets are fine', async () => {
    state.loaded = { fullConfig: configWith({}), environment: 'production' };
    const getConfig = await freshGetConfig();
    await getConfig();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('checks once even when the first calls run at the same time', async () => {
    const fullConfig = configWith({ handshakeSigningSecret: SHARED, previewSigningSecret: SHARED });
    state.loaded = { fullConfig, environment: 'production' };
    const getConfig = await freshGetConfig();
    await Promise.all([getConfig(), getConfig(), getConfig()]);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});
