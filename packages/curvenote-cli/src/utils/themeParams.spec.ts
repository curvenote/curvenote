import { describe, expect, test, vi } from 'vitest';
import type { Logger } from 'myst-cli-utils';
import { encodeThemeParams, withThemeParamsInServerUrl } from './themeParams';

function fakeLogger() {
  return { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

describe('encodeThemeParams', () => {
  test('is base64url JSON that needs no URL escaping', () => {
    const encoded = encodeThemeParams({ version: '0.17.5' });
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(JSON.parse(Buffer.from(encoded, 'base64url').toString())).toEqual({ version: '0.17.5' });
  });

  test('stays safe in a query string for any version text', () => {
    const encoded = encodeThemeParams({ version: '1.0.0-rc.1+build??>>' });
    expect(new URLSearchParams(`params=${encoded}`).get('params')).toBe(encoded);
  });
});

describe('withThemeParamsInServerUrl', () => {
  const started =
    '\n🔌 Server started on port 3100!  🥳 🎉\n\n\n\t👉  \u001b[32mhttp://localhost:3100\u001b[39m  👈\n\n';

  test('adds the params to the printed server link', () => {
    const logger = fakeLogger();
    withThemeParamsInServerUrl(logger as unknown as Logger, 'abc').info(started);
    expect(logger.info).toHaveBeenCalledWith(
      started.replace('http://localhost:3100', 'http://localhost:3100?params=abc'),
    );
    expect(logger.info.mock.calls[0][0]).toContain('?params=abc\u001b[39m');
  });

  test('works without colors', () => {
    const logger = fakeLogger();
    withThemeParamsInServerUrl(logger as unknown as Logger, 'abc').info(
      'Server started on port 3000! http://127.0.0.1:3000 done',
    );
    expect(logger.info).toHaveBeenCalledWith(
      'Server started on port 3000! http://127.0.0.1:3000?params=abc done',
    );
  });

  test('leaves other messages alone', () => {
    const logger = fakeLogger();
    const wrapped = withThemeParamsInServerUrl(logger as unknown as Logger, 'abc');
    wrapped.info('Fetching template from https://github.com/a/b.zip');
    wrapped.info('Content server on http://localhost:3100');
    expect(logger.info).toHaveBeenNthCalledWith(
      1,
      'Fetching template from https://github.com/a/b.zip',
    );
    expect(logger.info).toHaveBeenNthCalledWith(2, 'Content server on http://localhost:3100');
  });

  test('passes the other levels through', () => {
    const logger = fakeLogger();
    const wrapped = withThemeParamsInServerUrl(logger as unknown as Logger, 'abc');
    wrapped.warn('w');
    wrapped.error('e');
    wrapped.debug('d');
    expect(logger.warn).toHaveBeenCalledWith('w');
    expect(logger.error).toHaveBeenCalledWith('e');
    expect(logger.debug).toHaveBeenCalledWith('d');
  });
});
