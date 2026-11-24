/**
 * Keeps the authz shadow's records from the test server's stdout. The server prints each
 * disagreement as one line, `[authz-shadow] {…}` (one-line JSON after the tag); `append` gets the
 * JSON part of each such line. stdout arrives in chunks that may split a line, so a partial line is
 * held until its end arrives (or `flush`). Used by vitest.setup.ci.mjs when AUTHZ_SHADOW_OUT is set.
 */
const MARK = '[authz-shadow] {';

/** @param {(json: string) => void} append */
export function createShadowCollector(append) {
  let partial = '';
  const take = (line) => {
    const at = line.indexOf(MARK);
    if (at >= 0) append(line.slice(at + MARK.length - 1).trimEnd());
  };
  return {
    /** @param {string | Buffer} chunk */
    write(chunk) {
      const lines = (partial + chunk.toString()).split('\n');
      partial = lines.pop() ?? '';
      for (const line of lines) take(line);
    },
    flush() {
      if (partial) take(partial);
      partial = '';
    },
  };
}
