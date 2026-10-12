import type { Logger } from 'myst-cli-utils';

/** Information `curvenote start` passes to the theme in the `params` query argument. */
export type ThemeParams = { version: string };

// The link is wrapped in color codes, so the URL ends at whitespace or an escape character
const SERVER_URL = new RegExp(`http://[^\\s${String.fromCharCode(27)}]+`, 'g');

/** The value of `?params=`: the JSON, base64url encoded so it needs no URL escaping. */
export function encodeThemeParams(params: ThemeParams): string {
  return Buffer.from(JSON.stringify(params)).toString('base64url');
}

/**
 * The link myst prints when the theme is running is plain `http://host:port`, and nothing opens
 * a browser, so the query argument is added to that printed link.
 */
export function withThemeParamsInServerUrl(logger: Logger, params: string): Logger {
  const addParams = (arg: unknown) =>
    typeof arg === 'string' && arg.includes('Server started on port')
      ? arg.replace(SERVER_URL, (url) => `${url}?params=${params}`)
      : arg;
  return {
    debug: (...args) => logger.debug(...args),
    warn: (...args) => logger.warn(...args),
    error: (...args) => logger.error(...args),
    info: (...args) => logger.info(...args.map(addParams)),
  };
}
