/**
 * The SCMS origins a worker sends a token to. A Pub/Sub message names its own
 * `jobUrl` and `statusUrl`, so whoever can deliver a message could otherwise point the worker's
 * token (the message's, an exchanged one or a renewed one) at a host of their choosing. The
 * allowed origins come from the worker's configuration only: `withPubSubHandler`'s `scmsOrigins`
 * option, else the `SCMS_ALLOWED_ORIGINS` environment variable (origins separated by commas or
 * whitespace, e.g. `https://scms.example.org`).
 */

/** The environment variable read when `withPubSubHandler` is given no `scmsOrigins`. */
export const SCMS_ALLOWED_ORIGINS_ENV = 'SCMS_ALLOWED_ORIGINS';

/** A token was about to go to a URL off the allowed SCMS origin: nothing was sent. */
export class TokenDestinationRefused extends Error {
  /** The refused URL's origin (never its path or query). */
  readonly origin: string;

  constructor(origin: string) {
    super(`refused to send the job token to ${origin}: not the SCMS origin`);
    this.name = 'TokenDestinationRefused';
    this.origin = origin;
  }
}

/** The origin of an http(s) URL (`https://host[:port]`), or undefined. */
export function originOf(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    return parsed.origin;
  } catch {
    return undefined;
  }
}

function parseOrigins(entries: readonly string[], source: string): string[] {
  return entries.map((entry, index) => {
    const origin = originOf(entry.trim());
    if (!origin) {
      throw new Error(
        `${source}[${index}] must be an http(s) origin, e.g. https://scms.example.org`,
      );
    }
    return origin;
  });
}

/**
 * The allowed SCMS origins: `option` when given, else `SCMS_ALLOWED_ORIGINS`; undefined when
 * neither names any (not configured). Throws, naming the source, for an entry that is not an
 * http(s) URL.
 */
export function resolveScmsOrigins(
  option: readonly string[] | undefined,
  env: Record<string, string | undefined> = process.env,
): string[] | undefined {
  if (option !== undefined) {
    const origins = parseOrigins(option, 'scmsOrigins');
    return origins.length > 0 ? origins : undefined;
  }
  const raw = env[SCMS_ALLOWED_ORIGINS_ENV];
  if (!raw || raw.trim().length === 0) return undefined;
  const origins = parseOrigins(
    raw.split(/[\s,]+/).filter((entry) => entry.length > 0),
    SCMS_ALLOWED_ORIGINS_ENV,
  );
  return origins.length > 0 ? origins : undefined;
}

/**
 * A check for the URLs a token may go to: any URL when `origins` is undefined (today's behaviour),
 * else only those on one of `origins`. Throws `TokenDestinationRefused`.
 */
export function tokenDestinationCheck(
  origins: readonly string[] | undefined,
): (url: string) => void {
  if (!origins) return () => undefined;
  const allowed = new Set(origins);
  return (url: string) => {
    const origin = originOf(url);
    if (!origin || !allowed.has(origin)) throw new TokenDestinationRefused(origin ?? 'a non-URL');
  };
}
