/**
 * Redaction for worker logs and for the error a worker reports to the SCMS. A Pub/Sub message
 * carries the job's handshake in its attributes and can carry signed URLs (storage signatures,
 * report access tokens) in its data. Logs get a copy with those removed; what is sent to do the
 * work is never changed.
 *
 * Path segments are kept: a token in a URL path cannot be told apart from an id, so only a
 * JWT-shaped segment (`eyJ….….…`) is redacted there.
 */

export const REDACTED = '[redacted]';

/** Nesting deeper than this is replaced by `[truncated]` (no stack overflow on hostile input). */
const MAX_DEPTH = 50;

/** Words that make a key a credential when they are the key's last word (`accessToken`). */
const SECRET_WORDS = new Set([
  'handshake',
  'token',
  'tokens',
  'authorization',
  'auth',
  'secret',
  'secrets',
  'password',
  'passwords',
  'pass',
  'passwd',
  'signature',
  'sig',
  'cookie',
  'cookies',
  'credential',
  'credentials',
  'jwt',
  'bearer',
  'session',
  'apikey',
  'privatekey',
  // The token exchange's dispatch nonce (tokenExchangeNonce)
  'nonce',
]);

/** `<qualifier> key` pairs that name a credential (`apiKey`, `private_key`, `x-api-key`). */
const KEY_QUALIFIERS = new Set(['api', 'private', 'access', 'secret', 'signing']);

/** A key's words: camelCase, snake_case, kebab-case and dotted keys split, lower-cased. */
function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
}

/**
 * Whether a key names a credential, matched on whole words: `token`, `accessToken`, `x-api-key`,
 * `private_key` and a bare `key` are; `tokenCount`, `signatureRequired`, `cdnKey` are not.
 */
export function isSecretKey(key: string): boolean {
  const words = keyWords(key);
  if (words.length === 0) return false;
  const last = words[words.length - 1];
  if (SECRET_WORDS.has(last)) return true;
  if (last === 'key') return words.length === 1 || KEY_QUALIFIERS.has(words[words.length - 2]);
  return false;
}

/** A URL (any scheme) with a query string or fragment: keeps scheme, host and path. */
const URL_WITH_QUERY = /(\b[a-z][a-z0-9+.-]{0,31}:\/\/[^\s?#"'<>]*)[?#][^\s"'<>]*/gi;

/** A protocol-relative URL (`//host.tld/path?…`) with a query string or fragment. */
const PROTOCOL_RELATIVE_WITH_QUERY =
  /((?:^|(?<=[\s"'(=]))\/\/[A-Za-z0-9-]+\.[^\s?#"'<>]*)[?#][^\s"'<>]*/g;

/** A percent-encoded URL (`https%3A%2F%2F…%3F…`): drops its encoded query string. */
const ENCODED_URL_WITH_QUERY = /(%2F%2F(?:(?!%3F|%23)[^\s"'<>])*)(?:%3F|%23)[^\s"'<>]*/gi;

/** URL userinfo (`scheme://user:pass@host`). */
const URL_USERINFO = /(\b[a-z][a-z0-9+.-]{0,31}:\/\/)[^\s/?#@"'<>]+@/gi;

/** A JWT anywhere, including a URL path segment. */
const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g;

/** `Authorization: …`-style headers in text, with an optional auth scheme before the value. */
const AUTH_HEADER =
  /(\b(?:proxy-)?authorization["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|(?:(?:Basic|Bearer|Token|Digest)\s+)?[^\s"',;]+)/gi;

/** Credential-carrying headers by name (`x-api-key: …`, `cookie: …`). */
const KEY_HEADER =
  /(\b(?:x-api-key|api-key|cookie|set-cookie|x-handshake)["']?\s*:\s*)(?:"[^"]*"|'[^']*'|[^\s"',;]+)/gi;

/** A bearer credential in free text, quoted or not. */
const BEARER = /\bBearer\s+(?:"[^"]*"|'[^']*'|[^\s"',;]+)/gi;

/** HTTP Basic credentials in free text (`Basic dXNlcjpwYXNz`). */
const BASIC = /\bBasic\s+[A-Za-z0-9+/]{8,}={0,2}/g;

/** A `key=value` pair outside a URL; the value goes when the key names a credential. */
const PAIR = /(^|[^\w.%-])([A-Za-z][\w.-]*)=("[^"]*"|'[^']*'|[^\s&"',;]+)/g;

/** A `"key": "value"` pair of JSON embedded in text. */
const JSON_PAIR = /"([^"\\]{1,100})"(\s*:\s*)"(?:[^"\\]|\\.)*"/g;

function redactText(value: string): string {
  return value
    .replace(URL_USERINFO, `$1${REDACTED}@`)
    .replace(URL_WITH_QUERY, `$1?${REDACTED}`)
    .replace(PROTOCOL_RELATIVE_WITH_QUERY, `$1?${REDACTED}`)
    .replace(ENCODED_URL_WITH_QUERY, `$1%3F${REDACTED}`)
    .replace(JWT, REDACTED)
    .replace(AUTH_HEADER, `$1${REDACTED}`)
    .replace(KEY_HEADER, `$1${REDACTED}`)
    .replace(BEARER, REDACTED)
    .replace(BASIC, REDACTED)
    .replace(PAIR, (match, lead: string, key: string) =>
      isSecretKey(key) ? `${lead}${key}=${REDACTED}` : match,
    )
    .replace(JSON_PAIR, (match, key: string, sep: string) =>
      isSecretKey(key) ? `"${key}"${sep}"${REDACTED}"` : match,
    );
}

/** JSON held whole in a string: parsed, redacted as a value, and serialised again. */
function redactJsonString(value: string, depth: number): string | undefined {
  const trimmed = value.trim();
  if (!(trimmed.startsWith('{') || trimmed.startsWith('['))) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return undefined;
  }
  if (parsed === null || typeof parsed !== 'object') return undefined;
  return JSON.stringify(redactValue(parsed, new Set(), depth + 1));
}

/**
 * A string with every URL query string, URL userinfo, JWT, bearer / Basic / Authorization value,
 * credential `key=value` pair and credential field of embedded JSON replaced by `[redacted]`.
 */
export function redactString(value: string): string {
  return redactStringAt(value, 0);
}

function redactStringAt(value: string, depth: number): string {
  return redactJsonString(value, depth) ?? redactText(value);
}

/** The URL without its query string or fragment, which may hold a signature or token. */
export function redactUrl(url: string): string {
  return redactString(url);
}

function redactError(err: Error, ancestors: Set<object>, depth: number): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: err.name,
    message: redactStringAt(err.message, depth),
  };
  if (err.stack) out.stack = redactStringAt(err.stack, depth);
  const extra = err as Error & { code?: unknown; status?: unknown; cause?: unknown };
  if (typeof extra.code === 'string' || typeof extra.code === 'number') out.code = extra.code;
  if (typeof extra.status === 'number') out.status = extra.status;
  if (extra.cause !== undefined) out.cause = redactValue(extra.cause, ancestors, depth + 1);
  return out;
}

function redactValue(value: unknown, ancestors: Set<object>, depth: number): unknown {
  if (typeof value === 'string') return redactStringAt(value, depth);
  if (value === null || typeof value !== 'object') return value;
  // Only an object that contains itself is a cycle; one referenced twice is not.
  if (ancestors.has(value)) return '[circular]';
  if (depth >= MAX_DEPTH) return '[truncated]';
  ancestors.add(value);
  try {
    if (value instanceof Error) return redactError(value, ancestors, depth);
    if (Array.isArray(value)) return value.map((item) => redactValue(item, ancestors, depth + 1));
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] =
        isSecretKey(key) && item != null ? REDACTED : redactValue(item, ancestors, depth + 1);
    }
    return out;
  } finally {
    ancestors.delete(value);
  }
}

/**
 * A copy of `value` safe to log: values of secret-looking keys become `[redacted]`, and every
 * string is redacted as in `redactString`. Nested objects, arrays and errors (with their `cause`,
 * numeric `status` and `code`) are handled; the input is not changed.
 */
export function redact(value: unknown): unknown {
  return redactValue(value, new Set(), 0);
}

/** Pub/Sub message attributes safe to log: the handshake and other credentials redacted. */
export function redactAttributes(
  attrs: Record<string, unknown> | undefined,
): Record<string, unknown> {
  return redact(attrs ?? {}) as Record<string, unknown>;
}
