/**
 * The checks every place that takes a `cdn_key` or a path under one makes: the upload commit and
 * complete steps, private URL signing, the `/sign` route and the ETL register endpoint.
 */

/** A UUID, the shape of every key the server hands out (`uuidv7`, or a name-based v5 for a draft version started from a submission), in either case. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

// eslint-disable-next-line no-control-regex
const UNSAFE_IN_NAME = /[\\/\u0000-\u001f\u007f]/;

/**
 * Whether `name` stays one folder or file name whatever the storage provider or the CDN does with
 * it: not empty, `.` or `..`, with no `/`, `\` or control character, as written and
 * percent-decoded. A `%` that starts no escape (`50%.png`) is part of the name, and the name is
 * then checked with each valid escape in it decoded, so `a%2f%zz` still counts as holding a `/`.
 * With `barePercent: false` (a URL path, which must be valid percent-encoding) such a name is
 * refused.
 */
export function isPlainName(name: string, opts: { barePercent?: boolean } = {}): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(name);
  } catch {
    if (opts.barePercent === false) return false;
    decoded = name.replace(/%[0-9a-f]{2}/gi, (escape) =>
      String.fromCharCode(parseInt(escape.slice(1), 16)),
    );
  }
  return [name, decoded].every(
    (candidate) =>
      candidate !== '' &&
      candidate !== '.' &&
      candidate !== '..' &&
      !UNSAFE_IN_NAME.test(candidate),
  );
}

/**
 * The folders a `cdn_key` names on the CDN. Every dot is a folder separator: the CDN base URL of a
 * key is `<cdn>/<key with dots as slashes>/` (`getCdnBaseUrl`, `signCdnHost`), so `abc.123` is the
 * folder `abc/123/` and `<uuid>.files` is `<uuid>/files/`.
 */
export function cdnKeyFolders(key: string): string[] {
  return key.replace(/\./g, '/').split('/');
}

/**
 * A key as a folder path to compare keys by: its folders (dots as slashes), lower-cased, with no
 * leading or trailing slash. Two keys name the same folder, or one sits under the other, when these
 * are equal or one starts with the other and a `/`.
 */
export function cdnKeyPath(key: string): string {
  return key
    .toLowerCase()
    .replace(/\./g, '/')
    .replace(/^\/+|\/+$/g, '');
}

/** First folders a legacy key may not use: a submission's assets (`sub/`), a site's (`static/`). */
const RESERVED_FIRST_FOLDERS = new Set(['sub', 'static']);

/**
 * Why `key` may not be attached as a legacy (non-UUID) key, as the ETL register endpoint attaches
 * the pipeline's article folders (`Imported_Folder/May_2024/10.1101/2024.05.01.123456`,
 * `…/_updated_versions/<time>`), or undefined when it may. The key must be two
 * or more folders (dots count as folders, as the CDN reads them), with no leading or trailing
 * slash and no empty, `.` or `..` folder or unsafe character (`isPlainName`); its first folder may
 * not be a UUID (that is a work version's own folder), `sub` or `static`, in any case.
 */
export function legacyCdnKeyProblem(key: string): string | undefined {
  if (key.startsWith('/') || key.endsWith('/')) return 'it may not start or end with a slash';
  const folders = cdnKeyFolders(key);
  if (!folders.every((folder) => isPlainName(folder))) {
    return 'every folder must be a plain name (not empty, `.` or `..`)';
  }
  if (folders.length < 2) return 'it must have two or more folders';
  const first = folders[0].toLowerCase();
  if (isUuid(first)) return 'its first folder may not be a UUID';
  if (RESERVED_FIRST_FOLDERS.has(first)) return `it may not be under ${first}/`;
  return undefined;
}
